# LeetGit Setup Guide

Welcome to **LeetGit**! This personal Chrome extension automatically syncs your successful LeetCode submissions directly to a selected GitHub repository. 

Follow this guide step-by-step to install, configure, and use your personal LeetGit extension.

---

## 📂 Project Structure

Your extension workspace directory contains the following files:
*   `manifest.json` - Defines extension configurations, permissions, and background processes.
*   `content-main.js` - Runs in LeetCode's page context (`MAIN` world) to hook into `window.fetch` and intercept submission outcomes.
*   `content-isolated.js` - Runs in Chrome's `ISOLATED` world to handle message routing and query the LeetCode GraphQL API.
*   `background.js` - Handles GitHub file queries, commits, and local sync histories.
*   `popup.html`, `popup.css`, `popup.js` - The settings and sync dashboard.
*   `icon.png` - The custom-designed extension app icon.

---

## 🛠️ Step 1: Install the Extension in Google Chrome

To run your unpacked development extension locally:

1.  Open **Google Chrome**.
2.  Navigate to the Extensions management console:
    ```text
    chrome://extensions/
    ```
3.  In the top-right corner, enable the **Developer mode** toggle switch.
4.  In the top-left corner, click the **Load unpacked** button.
5.  Select your workspace folder containing the files:
    *   **Path**: `c:\Users\ayush\Desktop\yy`
6.  The **LeetGit** extension card will appear in the dashboard.
7.  Click the Puzzle icon (🧩) in the Chrome toolbar and click the Pin icon next to **LeetGit** (⚡) so it remains visible.

---

## 🔑 Step 2: Create a GitHub Personal Access Token (PAT)

LeetGit requires a token to write files to your repository on your behalf. Because the extension runs locally, no client secrets are stored on external servers.

1.  Log into your **GitHub** account.
2.  Click your profile picture in the top-right corner and select **Settings**.
3.  Scroll down the left sidebar and click **<> Developer settings** at the bottom.
4.  Click **Personal access tokens** and select **Tokens (classic)** (recommended).
5.  Click the **Generate new token** dropdown and select **Generate new token (classic)**.
6.  Configure the settings:
    *   **Note**: Type `LeetGit Sync Extension`
    *   **Expiration**: Select `90 days` or another duration (avoid choosing "No Expiration" for optimal security).
    *   **Scopes**: Check the box for **`repo`** (Full control of private/public repositories). This is the only permission needed.
7.  Scroll to the bottom and click **Generate token**.
8.  **Copy the token immediately** (e.g., `ghp_xxxxxxxxxxxx`). *You will not be able to see it again after closing the page.*

---

## ⚙️ Step 3: Configure the Extension Popup

1.  Click the **LeetGit** icon (⚡) in your Chrome toolbar.
2.  Provide the following details:
    *   **GitHub Personal Access Token (PAT)**: Paste the token copied in Step 2.
    *   **GitHub Repository**: Enter it as `owner/repository` (e.g., `ayush/leetcode-solutions`). *Note: Make sure this repository exists on GitHub before connecting.*
    *   **Branch**: Enter the default branch name (e.g., `main` or `master`). If left empty, it defaults to `main`.
    *   **Folder Prefix**: The target directory inside your repository (e.g., `LeetCode` or `leetcode`). If left empty, solutions will sync directly to the repository root.
3.  Click **Connect Repository**. LeetGit will validate your credentials against the GitHub API.
4.  Upon successful connection, the card will display your GitHub username, avatar, and repository target.

---

## 🚀 How to Use LeetGit

### 1. Automatic Syncing
Simply solve code problems on LeetCode:
*   Open any LeetCode problem (e.g., `https://leetcode.com/problems/two-sum/`).
*   Submit your solution.
*   Once the system processes and evaluates your solution as **"Accepted"**, LeetGit intercepts the verification, fetches the description, formats it to Markdown, and automatically pushes your code (`problems/0001-two-sum/solution.py`) and problem details (`problems/0001-two-sum/README.md`) directly to GitHub.

### 2. Manual Syncing (Fallback)
If a submission did not trigger, or if you want to back-sync a previously solved problem:
*   Open the LeetGit popup.
*   Under **Manual Problem Sync**, enter the problem slug (the portion of the URL after `/problems/`, e.g., `two-sum` or `longest-substring-without-repeating-characters`).
*   Click **Sync Now**. LeetGit will fetch your latest accepted code submission, download the question description, and push it to your GitHub repository.

### 3. Sync Log Management
The popup dashboard keeps a list of your 50 most recent successful syncs.
*   Each item shows the problem ID, title, programming language, submission date, and difficulty.
*   Click the **View Git** button next to any item to immediately open the repository folder containing that solution in a new browser tab.
