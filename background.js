// background.js
// Background service worker for LeetGit Chrome Extension.
// Handles GitHub API uploads, token validation, and sync logging.

const langMap = {
  'cpp': 'cpp',
  'java': 'java',
  'python': 'py',
  'python3': 'py',
  'c': 'c',
  'csharp': 'cs',
  'javascript': 'js',
  'typescript': 'ts',
  'golang': 'go',
  'go': 'go',
  'kotlin': 'kt',
  'rust': 'rs',
  'php': 'php',
  'swift': 'swift',
  'scala': 'scala',
  'ruby': 'rb',
  'bash': 'sh',
  'mysql': 'sql',
  'mssql': 'sql',
  'oraclesql': 'sql',
  'postgresql': 'sql'
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'test_connection') {
    const { pat, repo, branch } = message.payload;
    testGitHubConnection(pat, repo, branch)
      .then(result => sendResponse(result))
      .catch(err => sendResponse({ success: false, message: err.message }));
    return true; // Keep message channel open for async response
  }

  if (message.action === 'sync_submission') {
    handleSubmissionSync(message.payload)
      .then(result => sendResponse({ success: true, details: result }))
      .catch(err => {
        console.error('[LeetGit] Sync error:', err);
        sendResponse({ success: false, message: err.message });
      });
    return true; // Keep message channel open
  }
  
  if (message.action === 'manual_sync') {
    handleManualSync(message.payload)
      .then(result => sendResponse(result))
      .catch(err => {
        console.error('[LeetGit] Manual sync error:', err);
        sendResponse({ success: false, message: err.message });
      });
    return true; // Keep message channel open
  }
});

// Helper: Test connection to GitHub
async function testGitHubConnection(pat, repo, branch) {
  try {
    // 1. Verify User Token
    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        'Authorization': `token ${pat}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (userRes.status !== 200) {
      return { success: false, message: 'Invalid Personal Access Token.' };
    }

    const userData = await userRes.json();
    const login = userData.login;
    const avatarUrl = userData.avatar_url;

    // 2. Verify Repository Existence
    const repoRes = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: {
        'Authorization': `token ${pat}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    if (repoRes.status !== 200) {
      return { success: false, message: `Repository "${repo}" not found or unauthorized.` };
    }

    // 3. Verify Branch (if specified)
    if (branch) {
      const branchRes = await fetch(`https://api.github.com/repos/${repo}/branches/${branch}`, {
        headers: {
          'Authorization': `token ${pat}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });
      if (branchRes.status !== 200) {
        return { success: false, message: `Branch "${branch}" does not exist in repository.` };
      }
    }

    return { success: true, login, avatarUrl, message: 'Connected successfully!' };
  } catch (err) {
    return { success: false, message: `Network error: ${err.message}` };
  }
}

// Helper: Handle incoming submissions from content scripts
async function handleSubmissionSync(payload) {
  // Retrieve settings
  const settings = await chrome.storage.local.get([
    'github_pat',
    'github_repo',
    'github_branch',
    'github_prefix'
  ]);

  const token = settings.github_pat;
  const repo = settings.github_repo;
  const branch = settings.github_branch || 'main';
  const prefix = settings.github_prefix || 'LeetCode';

  if (!token || !repo) {
    throw new Error('GitHub sync is not configured. Please enter your settings in the extension popup.');
  }

  const { slug, lang, code, stats, question } = payload;

  const ext = langMap[lang] || 'txt';
  const paddedId = padId(question.id);
  const problemFolder = `${paddedId}-${slug}`;
  
  // Format folder path prefix
  const basePath = prefix.trim() ? `${prefix.trim()}/problems/${problemFolder}` : `problems/${problemFolder}`;
  const solutionPath = `${basePath}/solution.${ext}`;
  const readmePath = `${basePath}/README.md`;

  // 1. Create README Content
  const difficultyBadge = getDifficultyBadge(question.difficulty);
  const cleanDescription = cleanHtmlToMarkdown(question.content);

  const readmeContent = `# ${question.id}. ${question.title}

## Difficulty
${difficultyBadge}

## Submissions Stats
- **Runtime**: ${stats.runtime} (${stats.runtimePercentile || 'N/A'})
- **Memory**: ${stats.memory} (${stats.memoryPercentile || 'N/A'})

## Problem Description
${cleanDescription}
`;

  // 2. Commit Files Sequentially (to avoid ref update race conditions on GitHub)
  console.log(`[LeetGit] Uploading solution code to path: ${solutionPath}`);
  const codeSuccess = await commitToGitHub(repo, solutionPath, code, token, branch, `Sync solution for LeetCode ${question.id} - ${question.title}`);
  
  console.log(`[LeetGit] Uploading README.md to path: ${readmePath}`);
  const readmeSuccess = await commitToGitHub(repo, readmePath, readmeContent, token, branch, `Sync description for LeetCode ${question.id} - ${question.title}`);

  if (codeSuccess && readmeSuccess) {
    await addSyncLog({
      id: question.id,
      title: question.title,
      difficulty: question.difficulty,
      lang: lang,
      slug: slug,
      timestamp: new Date().toISOString()
    });
  }

  return { codePath: solutionPath, readmePath, success: codeSuccess && readmeSuccess };
}

// Helper: Manual sync from popup
async function handleManualSync(payload) {
  const { slug } = payload;
  if (!slug) throw new Error('Problem slug is required.');

  // Check storage for token/repo
  const settings = await chrome.storage.local.get([
    'github_pat',
    'github_repo',
    'github_branch',
    'github_prefix'
  ]);

  if (!settings.github_pat || !settings.github_repo) {
    throw new Error('Please configure LeetGit details first.');
  }

  // Fetch from LeetCode GraphQL
  // We make a fetch from background worker to LeetCode GraphQL
  // Note: If private question, background worker fetch may not have cookie context if user hasn't active cookies on background,
  // but for public questions it works perfectly. For private ones it falls back or requires page login.
  const origin = 'https://leetcode.com';
  const graphqlUrl = `${origin}/graphql`;
  const query = `
    query getQuestionDetail($titleSlug: String!) {
      question(titleSlug: $titleSlug) {
        questionId
        questionFrontendId
        title
        content
        difficulty
        codeSnippets {
          lang
          langSlug
          code
        }
      }
    }
  `;

  const response = await fetch(graphqlUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify({
      query,
      variables: { titleSlug: slug }
    })
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch from LeetCode GraphQL. Status: ${response.status}`);
  }

  const resJson = await response.json();
  const questionInfo = resJson?.data?.question;
  if (!questionInfo) {
    throw new Error(`LeetCode problem with slug "${slug}" not found.`);
  }

  // For manual sync, since we don't have user code submitted at this instant, 
  // we look up codeSnippets or write a placeholder file containing template code
  // or retrieve user's last accepted submission code if possible!
  // Wait! Can we retrieve user's last accepted submission?
  // Let's try to fetch user's submissions for this problem from GraphQL or write a placeholder.
  // Actually, let's query for the submissions of this question first!
  // LeetCode allows querying submissions for a specific question slug.
  // Let's see: if we can't find submissions, we can write the starter template.
  // Wait, let's try to query submissions:
  let userCode = '';
  let userLang = 'python3';
  let stats = { runtime: 'N/A', runtimePercentile: 'N/A', memory: 'N/A', memoryPercentile: 'N/A' };

  try {
    const submissions = await fetchLastAcceptedSubmission(slug);
    if (submissions && submissions.length > 0) {
      const best = submissions[0];
      userCode = best.code;
      userLang = best.lang;
      stats = {
        runtime: best.runtime || 'N/A',
        runtimePercentile: best.runtimePercentile || 'N/A',
        memory: best.memory || 'N/A',
        memoryPercentile: best.memoryPercentile || 'N/A'
      };
    }
  } catch (err) {
    console.warn('[LeetGit] Failed to fetch last accepted submission, falling back to starter snippet:', err);
  }

  if (!userCode) {
    // Fallback: write the first starter snippet
    const snippet = questionInfo.codeSnippets?.find(s => s.langSlug === 'python3') || questionInfo.codeSnippets?.[0];
    userCode = snippet ? snippet.code : '// No code available. Add your solution here.';
    userLang = snippet ? snippet.langSlug : 'javascript';
  }

  const syncResult = await handleSubmissionSync({
    slug,
    lang: userLang,
    code: userCode,
    stats,
    question: {
      id: questionInfo.questionFrontendId,
      title: questionInfo.title,
      content: questionInfo.content,
      difficulty: questionInfo.difficulty
    }
  });

  return { success: true, details: syncResult };
}

// Fetch user's submissions history to find the last accepted one
async function fetchLastAcceptedSubmission(titleSlug) {
  const query = `
    query submissionList($offset: Int!, $limit: Int!, $lastKey: String, $questionSlug: String!) {
      submissionList(offset: $offset, limit: $limit, lastKey: $lastKey, questionSlug: $questionSlug) {
        submissions {
          id
          statusDisplay
          lang
          runtime
          timestamp
          url
        }
      }
    }
  `;

  // Fetch submission list
  const response = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      variables: { offset: 0, limit: 20, questionSlug: titleSlug }
    })
  });

  const resJson = await response.json();
  const submissions = resJson?.data?.submissionList?.submissions || [];
  const accepted = submissions.filter(s => s.statusDisplay === 'Accepted');

  if (accepted.length === 0) return null;

  // Fetch details of the last accepted submission to get its code
  // The submission detail page requires scrap or fetch.
  // Wait, can we fetch details from GraphQL? Yes, using submissionDetails query
  const firstAcceptedId = accepted[0].id;
  const detailQuery = `
    query submissionDetails($submissionId: Int!) {
      submissionDetails(submissionId: $submissionId) {
        code
        timestamp
        runtime
        runtimePercentile
        memory
        memoryPercentile
        lang {
          name
        }
      }
    }
  `;

  const detailResponse = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: detailQuery,
      variables: { submissionId: parseInt(firstAcceptedId) }
    })
  });

  const detailJson = await detailResponse.json();
  const details = detailJson?.data?.submissionDetails;

  if (details) {
    return [{
      code: details.code,
      lang: details.lang.name,
      runtime: details.runtime,
      runtimePercentile: details.runtimePercentile ? parseFloat(details.runtimePercentile).toFixed(1) + '%' : '',
      memory: details.memory,
      memoryPercentile: details.memoryPercentile ? parseFloat(details.memoryPercentile).toFixed(1) + '%' : ''
    }];
  }

  return null;
}

// GitHub API Commit Helper
async function commitToGitHub(repo, path, content, token, branch, commitMsg) {
  try {
    // 1. Check if file exists and get SHA
    const getUrl = `https://api.github.com/repos/${repo}/contents/${path}?ref=${branch}`;
    const getRes = await fetch(getUrl, {
      headers: {
        'Authorization': `token ${token}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });

    let sha = null;
    if (getRes.status === 200) {
      const fileData = await getRes.json();
      sha = fileData.sha;
    }

    // 2. Base64 Encode safe for unicode characters
    const base64Content = btoa(String.fromCharCode(...new TextEncoder().encode(content)));

    // 3. Commit PUT request
    const putUrl = `https://api.github.com/repos/${repo}/contents/${path}`;
    const putBody = {
      message: commitMsg,
      content: base64Content,
      branch: branch
    };
    if (sha) {
      putBody.sha = sha;
    }

    const putRes = await fetch(putUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `token ${token}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(putBody)
    });

    if (!putRes.ok) {
      const errData = await putRes.json();
      console.error('[LeetGit] Commit PUT failed:', errData);
      return false;
    }

    return true;
  } catch (e) {
    console.error('[LeetGit] Commit error:', e);
    return false;
  }
}

// Utility: Pad question ID to 4 digits (e.g. 1 -> 0001)
function padId(id) {
  if (!id) return '0000';
  const num = parseInt(id);
  if (isNaN(num)) return id;
  return num.toString().padStart(4, '0');
}

// Utility: Difficulty badges
function getDifficultyBadge(difficulty) {
  if (!difficulty) return '';
  const diff = difficulty.toLowerCase();
  if (diff === 'easy') {
    return '![Easy](https://img.shields.io/badge/Difficulty-Easy-brightgreen)';
  } else if (diff === 'medium') {
    return '![Medium](https://img.shields.io/badge/Difficulty-Medium-orange)';
  } else if (diff === 'hard') {
    return '![Hard](https://img.shields.io/badge/Difficulty-Hard-red)';
  }
  return `**${difficulty}**`;
}

// Utility: Clean LeetCode description HTML into readable Markdown
function cleanHtmlToMarkdown(html) {
  if (!html) return '';

  let md = html;

  // Replace preformatted code blocks
  md = md.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (match, content) => {
    const cleanContent = content.replace(/<[^>]+>/g, '');
    return `\n\`\`\`\n${cleanContent.trim()}\n\`\`\`\n`;
  });

  // Replace inline code tags
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (match, content) => {
    const cleanContent = content.replace(/<[^>]+>/g, '');
    return `\`${cleanContent}\``;
  });

  // Convert headings
  md = md.replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n### $1\n');

  // Convert paragraphs and line breaks
  md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n');
  md = md.replace(/<br\s*\/?>/gi, '\n');

  // Convert bold and italics
  md = md.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
  md = md.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\2>/gi, '*$2*');

  // Convert list tags
  md = md.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, '\n$1\n');
  md = md.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, '\n$1\n');
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n* $1');

  // Strip remaining HTML tags
  md = md.replace(/<[^>]+>/g, '');

  // Decode standard HTML entities
  const entities = {
    '&nbsp;': ' ',
    '&lt;': '<',
    '&gt;': '>',
    '&amp;': '&',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&#96;': '`',
    '\u00A0': ' '
  };
  for (const [entity, replacement] of Object.entries(entities)) {
    md = md.split(entity).join(replacement);
  }

  // Remove excessive newlines
  return md.replace(/\n{3,}/g, '\n\n').trim();
}

// Log managing helper
async function addSyncLog(logEntry) {
  const data = await chrome.storage.local.get(['sync_logs']);
  const logs = data.sync_logs || [];
  logs.unshift(logEntry);
  if (logs.length > 50) {
    logs.pop();
  }
  await chrome.storage.local.set({ sync_logs: logs });
}
