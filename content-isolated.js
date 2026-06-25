// content-isolated.js
// Runs in the extension's ISOLATED world context. 
// Listens to postMessage events from the MAIN world and fetches question details via GraphQL.

(function() {
  window.addEventListener('message', async (event) => {
    // Check message source
    if (event.source !== window) return;

    // Filter for our custom submission success event
    if (event.data && event.data.type === 'LEETCODE_SUBMISSION_SUCCESS') {
      const submissionData = event.data.data;
      console.log('[LeetGit] Intercepted successful submission:', submissionData.slug);

      try {
        const questionInfo = await fetchQuestionDetails(submissionData.slug);
        if (questionInfo) {
          // Send all collected details to the background worker for GitHub syncing
          chrome.runtime.sendMessage({
            action: 'sync_submission',
            payload: {
              slug: submissionData.slug,
              lang: submissionData.lang,
              code: submissionData.code,
              stats: submissionData.stats,
              question: {
                id: questionInfo.questionFrontendId,
                title: questionInfo.title,
                content: questionInfo.content,
                difficulty: questionInfo.difficulty
              }
            }
          }, (response) => {
            if (chrome.runtime.lastError) {
              console.error('[LeetGit] Background sync message failed:', chrome.runtime.lastError);
            } else {
              console.log('[LeetGit] Sync triggered successfully, status:', response);
            }
          });
        }
      } catch (err) {
        console.error('[LeetGit] Error gathering question details:', err);
      }
    }
  });

  // Query LeetCode's GraphQL API using the page origin cookies
  async function fetchQuestionDetails(titleSlug) {
    const origin = window.location.origin;
    const graphqlUrl = `${origin}/graphql`;

    const query = `
      query getQuestionDetail($titleSlug: String!) {
        question(titleSlug: $titleSlug) {
          questionId
          questionFrontendId
          title
          content
          difficulty
        }
      }
    `;

    try {
      const response = await fetch(graphqlUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          query: query,
          variables: { titleSlug }
        })
      });

      if (!response.ok) {
        throw new Error(`GraphQL request failed: ${response.statusText}`);
      }

      const resJson = await response.json();
      return resJson?.data?.question;
    } catch (e) {
      console.error('[LeetGit] Failed to fetch problem details via GraphQL:', e);
      return null;
    }
  }
})();
