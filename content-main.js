// content-main.js
// Runs in the page's execution context (MAIN world) to intercept network fetch requests.

(function() {
  // Prevent duplicate injection
  if (window.leetGitInjected) return;
  window.leetGitInjected = true;

  const originalFetch = window.fetch;
  window.pendingSubmissions = window.pendingSubmissions || {};

  window.fetch = async function(...args) {
    const url = (args[0] instanceof Request) ? args[0].url : args[0];
    const options = (args[0] instanceof Request) ? args[0] : args[1];

    let isSubmit = false;
    let submitBodyText = '';

    if (typeof url === 'string' && (url.includes('/submit/') || url.includes('/submit'))) {
      isSubmit = true;
      if (args[0] instanceof Request) {
        try {
          submitBodyText = await args[0].clone().text();
        } catch (e) {
          console.error('[LeetGit] Failed to clone submit request stream:', e);
        }
      } else if (options && options.body) {
        submitBodyText = typeof options.body === 'string' ? options.body : '';
      }
    }

    let isCheck = false;
    let submissionIdToCheck = '';
    if (typeof url === 'string' && url.includes('/check/')) {
      isCheck = true;
      const match = url.match(/\/detail\/([^/]+)\/check/);
      if (match) {
        submissionIdToCheck = match[1];
      }
    }

    const response = await originalFetch.apply(this, args);

    if (!response.ok) return response;

    if (isSubmit && submitBodyText) {
      try {
        const body = JSON.parse(submitBodyText);
        const lang = body.lang;
        const code = body.typed_code;

        // Extract problem slug from URL (e.g. /problems/two-sum/submit/)
        const slugMatch = url.match(/\/problems\/([^/]+)/);
        const slug = slugMatch ? slugMatch[1] : '';

        const cloneRes = response.clone();
        cloneRes.json().then(data => {
          const submissionId = data.submission_id;
          if (submissionId) {
            window.pendingSubmissions[submissionId] = { lang, code, slug };
          }
        }).catch(err => {
          console.error('[LeetGit] Error parsing submit response JSON:', err);
        });
      } catch (e) {
        console.error('[LeetGit] Error processing submission body:', e);
      }
    }

    if (isCheck && submissionIdToCheck) {
      const cloneRes = response.clone();
      cloneRes.json().then(data => {
        if (data.state === 'SUCCESS') {
          const pending = window.pendingSubmissions[submissionIdToCheck];
          if (pending) {
            if (data.status_msg === 'Accepted') {
              const stats = {
                runtime: data.status_runtime || data.runtime || '',
                runtimePercentile: data.runtime_percentile ? parseFloat(data.runtime_percentile).toFixed(1) + '%' : '',
                memory: data.status_memory || data.memory || '',
                memoryPercentile: data.memory_percentile ? parseFloat(data.memory_percentile).toFixed(1) + '%' : ''
              };

              // Post the success message to the ISOLATED world content script
              window.postMessage({
                type: 'LEETCODE_SUBMISSION_SUCCESS',
                data: {
                  slug: pending.slug,
                  lang: pending.lang,
                  code: pending.code,
                  stats: stats
                }
              }, '*');
            }
            // Clear reference once execution finishes
            delete window.pendingSubmissions[submissionIdToCheck];
          }
        }
      }).catch(err => {
        console.error('[LeetGit] Error parsing check response JSON:', err);
      });
    }

    return response;
  };
})();
