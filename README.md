# LaunchLens

**A first-deploy coach for GitHub Pages.** Paste a public repository URL and get a plain-language report about common static-site publishing problems, with a first fix and steps you can copy.

## What it checks

- Whether `index.html` is in the configured Pages publishing folder.
- Local CSS, JavaScript, image, media, and favicon paths.
- File-name capitalization mismatches that can break on GitHub Pages.
- The page title, document language, mobile viewport, and image alt attributes.
- Whether the GitHub Pages API reports a configured site and its source branch/folder.

The scan reads public GitHub repository data in the browser. It does not require a GitHub token, sign-in, server, or database. Private repositories are not supported. GitHub API rate limits may temporarily pause scans.

The sample report is clearly labeled and uses invented sample data.

## Run on your computer

1. Install Node.js 22 or newer.
2. Open this project folder in a terminal.
3. Run `npm install` once.
4. Run `npm run dev`.
5. Open the local address Vite shows in the terminal.

## Publish with GitHub Pages

This project includes a GitHub Actions workflow that builds and publishes the app.

1. Push the project files to a separate GitHub repository on the `main` branch.
2. In the repository, open **Settings → Pages**.
3. Under the build source, select **GitHub Actions**.
4. Open the **Actions** tab and wait for the deployment workflow to finish.
5. The deployed link appears in **Settings → Pages**.

## Project structure

- `src/App.tsx` — responsive app interface and report cards.
- `src/analyzer.ts` — repository URL parsing and public GitHub API checks.
- `src/styles.css` — responsive styling and reduced-motion support.
- `.github/workflows/deploy.yml` — build and publish workflow.

## Scope and privacy

LaunchLens is a guided repository check, not a guarantee that a deployment will render perfectly. It cannot inspect private repositories, GitHub Actions logs, custom build steps, or every browser runtime problem. Always open the published URL after GitHub finishes building the site.

Only enter a public GitHub repository URL. The app never requests an access token or password.

