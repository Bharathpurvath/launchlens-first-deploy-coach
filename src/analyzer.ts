export type FindingKind = 'fix' | 'check' | 'good'

export type Finding = {
  id: string
  kind: FindingKind
  title: string
  summary: string
  steps?: string[]
  file?: string
  href?: string
}

export type ScanReport = {
  owner: string
  repo: string
  branch: string
  publishFolder: string
  pagesUrl: string
  pagesEnabled: boolean | null
  pagesStatus: string | null
  filesCount: number
  scannedAt: string
  findings: Finding[]
}

type GithubRepo = {
  name: string
  full_name: string
  default_branch: string
  html_url: string
  owner: { login: string }
}

type GithubTree = {
  truncated?: boolean
  tree: Array<{ path: string; type: string }>
}

type GithubFile = {
  content: string
  encoding: string
}

type GithubPages = {
  html_url?: string
  status?: string
  source?: { branch?: string; path?: string }
}

const API = 'https://api.github.com'
const GH_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
}

export function parseGithubRepository(value: string): { owner: string; repo: string } {
  const normalized = value.trim().replace(/\.git\/?$/, '').replace(/\/$/, '')
  const match = normalized.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/]+)\/([^/#?]+)(?:[/?#].*)?$/i)
  if (!match) {
    throw new Error('Paste a GitHub repository address like https://github.com/your-name/your-site')
  }
  return { owner: decodeURIComponent(match[1]), repo: decodeURIComponent(match[2]) }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: GH_HEADERS })
  if (response.status === 403) {
    throw new Error('GitHub is temporarily limiting requests. Wait a minute, then try again.')
  }
  if (response.status === 404) {
    throw new Error('I could not find that public repository. Check the owner and repository name, then try again.')
  }
  if (!response.ok) {
    throw new Error('GitHub returned an error (' + response.status + '). Please try again in a moment.')
  }
  return response.json() as Promise<T>
}

function finding(
  id: string,
  kind: FindingKind,
  title: string,
  summary: string,
  steps?: string[],
  file?: string,
  href?: string,
): Finding {
  return { id, kind, title, summary, steps, file, href }
}

function isExternal(reference: string): boolean {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference)
    || reference.startsWith('#')
}

function getRepoPath(reference: string, documentPath: string): { path: string; absolute: boolean } | null {
  if (isExternal(reference)) return null
  const cleanReference = reference.split('#')[0].split('?')[0]
  if (!cleanReference) return null
  const absolute = cleanReference.startsWith('/')
  const base = absolute ? 'https://launchlens.invalid/' : 'https://launchlens.invalid/' + documentPath.split('/').slice(0, -1).join('/') + '/'
  const url = new URL(cleanReference, base)
  return { path: decodeURIComponent(url.pathname).replace(/^\/+/, ''), absolute }
}

function matchFile(path: string, exactPaths: Set<string>, lowerPaths: Map<string, string>): 'exact' | 'case' | 'missing' {
  if (exactPaths.has(path)) return 'exact'
  if (lowerPaths.has(path.toLowerCase())) return 'case'
  return 'missing'
}

export async function analyzeRepository(value: string): Promise<ScanReport> {
  const { owner, repo } = parseGithubRepository(value)
  const rootUrl = 'https://github.com/' + owner + '/' + repo
  const [metadata, pagesResponse] = await Promise.all([
    getJson<GithubRepo>(API + '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo)),
    fetch(API + '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/pages', { headers: GH_HEADERS }).catch(() => null),
  ])

  let pageConfig: GithubPages | null = null
  let pagesEnabled: boolean | null = null
  let pagesStatus: string | null = null

  if (pagesResponse?.ok) {
    pagesEnabled = true
    pageConfig = await pagesResponse.json() as GithubPages
    pagesStatus = pageConfig.status ?? null
  } else if (pagesResponse?.status === 404) {
    pagesEnabled = false
  }

  const branch = pageConfig?.source?.branch || metadata.default_branch
  const publishFolder = (pageConfig?.source?.path || '/').replace(/^\/+|\/+$/g, '')
  const treeUrl = API + '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/git/trees/' + encodeURIComponent(branch) + '?recursive=1'
  const tree = await getJson<GithubTree>(treeUrl)
  const paths = tree.tree.filter(item => item.type === 'blob').map(item => item.path)
  const pathSet = new Set(paths)
  const lowerPaths = new Map(paths.map(path => [path.toLowerCase(), path]))
  const findings: Finding[] = []
  const siteUrl = 'https://' + owner + '.github.io/' + (repo.toLowerCase() === (owner + '.github.io').toLowerCase() ? '' : repo + '/')
  const pagesUrl = pageConfig?.html_url ?? siteUrl
  const expectedHomePath = (publishFolder ? publishFolder + '/' : '') + 'index.html'
  const rootIndexState = matchFile(expectedHomePath, pathSet, lowerPaths)
  let indexPath = expectedHomePath

  if (rootIndexState === 'missing') {
    const nested = paths.filter(path => /(^|\/)index\.html$/i.test(path))
      .sort((a, b) => a.split('/').length - b.split('/').length)[0]

    if (nested) {
      indexPath = nested
      findings.push(finding(
        'nested-index',
        'fix',
        'Your homepage is outside the selected publishing folder',
        'GitHub Pages expects "' + expectedHomePath + '". I found the homepage at "' + nested + '" instead.',
        [
          'Open the repository and open ' + nested + '.',
          'Choose the edit button, then move or rename the file to ' + expectedHomePath + '.',
          'Save the change, then wait for GitHub Pages to publish again.',
        ],
        nested,
        rootUrl + '/edit/' + encodeURIComponent(branch) + '/' + nested.split('/').map(encodeURIComponent).join('/'),
      ))
    } else {
      findings.push(finding(
        'missing-index',
        'fix',
        'The published folder has no index.html',
        'A GitHub Pages site needs an index.html file in the folder selected in Pages settings.',
        [
          'In your repository, select Add file, then Create new file.',
          'Name the file index.html and paste in your website HTML.',
          'Commit the file, then open Pages settings and confirm the publishing folder.',
        ],
        undefined,
        rootUrl + '/new/' + encodeURIComponent(branch),
      ))
    }
  } else if (rootIndexState === 'case') {
    const actual = lowerPaths.get(expectedHomePath.toLowerCase()) ?? expectedHomePath.toUpperCase()
    indexPath = actual
    findings.push(finding(
      'index-case',
      'fix',
      'The homepage filename uses different capital letters',
      'GitHub Pages looks for the exact lowercase path ' + expectedHomePath + '. This repository has ' + actual + '.',
      [
        'Open ' + actual + ' in the repository.',
        'Edit its filename so it is exactly ' + expectedHomePath + ', with matching capital letters.',
        'Save the change and wait for Pages to publish again.',
      ],
      actual,
      rootUrl + '/edit/' + encodeURIComponent(branch) + '/' + actual.split('/').map(encodeURIComponent).join('/'),
    ))
  } else {
    findings.push(finding('index-ok', 'good', 'The homepage is in the selected Pages folder', 'I found ' + expectedHomePath + ' where GitHub Pages expects it.', undefined, expectedHomePath, rootUrl + '/blob/' + encodeURIComponent(branch) + '/' + expectedHomePath.split('/').map(encodeURIComponent).join('/')))
  }

  if (rootIndexState !== 'missing' || indexPath !== expectedHomePath) {
    try {
      const fileUrl = API + '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/contents/' + indexPath.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(branch)
      const file = await getJson<GithubFile>(fileUrl)
      if (file.encoding === 'base64') {
        const binary = atob(file.content.replace(/\s/g, ''))
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
        const html = new TextDecoder().decode(bytes)
        analyzeHtml(html, indexPath, rootUrl, branch, pathSet, lowerPaths, findings)
      }
    } catch {
      findings.push(finding('read-index', 'check', 'I could not inspect the homepage source', 'The repository was found, but GitHub did not return the HTML file. The repository structure checks are still useful.'))
    }
  }

  if (tree.truncated) {
    findings.push(finding('large-repo', 'check', 'This repository has a large file tree', 'GitHub shortened the file list, so a few asset checks may be incomplete. The homepage and publishing guidance are still available.'))
  }

  if (pagesEnabled === false) {
    findings.push(finding(
      'pages-off',
      'check',
      'GitHub Pages is not enabled yet',
      'The repository is public, but Pages settings do not show a published site.',
      [
        'Open Settings, then Pages.',
        'Under Build and deployment, choose Deploy from a branch.',
        'Choose ' + branch + ' and /(root), then save.',
        'Refresh this report after GitHub finishes the first build.',
      ],
      undefined,
      rootUrl + '/settings/pages',
    ))
  } else if (pagesEnabled === true) {
    const statusText = pagesStatus ? ' GitHub reports the build status as ' + pagesStatus + '.' : ''
    findings.push(finding('pages-on', 'good', 'GitHub Pages is configured', 'The Pages API returned a site address.' + statusText, undefined, undefined, pagesUrl))
  } else {
    findings.push(finding('pages-unknown', 'check', 'Check the Pages setting in GitHub', 'GitHub did not return Pages status for this repository. Open Settings → Pages to confirm the source and build status.', undefined, undefined, rootUrl + '/settings/pages'))
  }

  return {
    owner,
    repo,
    branch,
    publishFolder,
    pagesUrl,
    pagesEnabled,
    pagesStatus,
    filesCount: paths.length,
    scannedAt: new Date().toISOString(),
    findings,
  }
}

function analyzeHtml(
  html: string,
  documentPath: string,
  rootUrl: string,
  branch: string,
  paths: Set<string>,
  lowerPaths: Map<string, string>,
  findings: Finding[],
): void {
  const document = new DOMParser().parseFromString(html, 'text/html')
  const editUrl = rootUrl + '/edit/' + encodeURIComponent(branch) + '/' + documentPath.split('/').map(encodeURIComponent).join('/')
  const title = document.querySelector('title')?.textContent?.trim()
  const language = document.documentElement.getAttribute('lang')
  const viewport = document.querySelector('meta[name="viewport"]')

  if (title) {
    findings.push(finding('title-ok', 'good', 'The page has a browser title', 'I found the title “' + title + '”.', undefined, documentPath, editUrl))
  } else {
    findings.push(finding('title-missing', 'check', 'Add a page title', 'A title helps browser tabs and search results describe your site.', [
      'Open ' + documentPath + ' in the repository.',
      'Inside the head section, add <title>Your website name</title>.',
      'Save and publish the change.',
    ], documentPath, editUrl))
  }

  if (!language) {
    findings.push(finding('lang-missing', 'check', 'Tell browsers which language the page uses', 'The opening html tag has no language setting. For an English page, use <html lang="en">.', [
      'Open ' + documentPath + ' in the repository.',
      'Change the opening html tag to include lang="en".',
      'Use another language code if your page is written in a different language.',
    ], documentPath, editUrl))
  }

  if (!viewport) {
    findings.push(finding('viewport-missing', 'check', 'Add the mobile viewport setting', 'Without it, phones may show a tiny desktop-width page.', [
      'Open ' + documentPath + ' and find the head section.',
      'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
      'Save and check the page on a phone-sized screen.',
    ], documentPath, editUrl))
  } else {
    findings.push(finding('viewport-ok', 'good', 'The page includes mobile viewport settings', 'This helps the layout use the real screen width on phones.', undefined, documentPath, editUrl))
  }

  const localReferences: Array<{ selector: string; attribute: string; label: string }> = [
    { selector: 'link[rel~="stylesheet"][href]', attribute: 'href', label: 'stylesheet' },
    { selector: 'script[src]', attribute: 'src', label: 'script' },
    { selector: 'img[src]', attribute: 'src', label: 'image' },
    { selector: 'source[src]', attribute: 'src', label: 'media file' },
    { selector: 'link[rel~="icon"][href]', attribute: 'href', label: 'icon' },
  ]
  const checked = new Set<string>()
  const hasStyles = Boolean(document.querySelector('style, link[rel~="stylesheet"][href]'))

  for (const group of localReferences) {
    for (const element of document.querySelectorAll(group.selector)) {
      const reference = element.getAttribute(group.attribute)
      if (!reference) continue
      const resolved = getRepoPath(reference, documentPath)
      if (!resolved) continue
      const match = matchFile(resolved.path, paths, lowerPaths)
      const key = resolved.path + ':' + group.label
      if (checked.has(key)) continue
      checked.add(key)

      if (match === 'missing') {
        findings.push(finding(
          'missing-' + key,
          'fix',
          'A ' + group.label + ' file link does not match a repository file',
          'The page asks for “' + reference + '”, but I could not find “' + resolved.path + '” in this repository.',
          [
            'Check the filename and folder in the repository.',
            'Update the reference in ' + documentPath + ' so it exactly matches, including capital letters.',
            'Commit both files and reload the published site.',
          ],
          documentPath,
          editUrl,
        ))
      } else if (match === 'case') {
        const actual = lowerPaths.get(resolved.path.toLowerCase()) ?? resolved.path
        findings.push(finding(
          'case-' + key,
          'fix',
          'A ' + group.label + ' link has different capital letters',
          'The HTML requests “' + resolved.path + '”, but the repository file is “' + actual + '”. GitHub Pages treats those as different names.',
          [
            'Open ' + documentPath + ' and change the link to exactly “' + actual + '”.',
            'Keep the spelling and capital letters identical in both places.',
            'Save and let GitHub publish the update.',
          ],
          documentPath,
          editUrl,
        ))
      } else if (resolved.absolute) {
        findings.push(finding(
          'absolute-' + key,
          'check',
          'A file link starts at the website domain root',
          '“' + reference + '” may work on a personal site but can point to the wrong place on a repository site such as ' + ownerRepoHint(rootUrl) + '.',
          [
            'Open ' + documentPath + ' and find the “' + reference + '” link.',
            'Use a relative path such as “./style.css” for a file beside index.html.',
            'Preview the published site and make sure the file loads.',
          ],
          documentPath,
          editUrl,
        ))
      }
    }
  }

  if (!hasStyles) {
    findings.push(finding('no-styles', 'check', 'I did not find a linked local stylesheet', 'If your site uses a separate CSS file, confirm that the link tag is in the head section and points to the correct file.', [
      'Open ' + documentPath + ' and find the head section.',
      'Add a link tag for your CSS file, for example <link rel="stylesheet" href="style.css">.',
      'Make sure the CSS file is in the same folder or update the path.',
    ], documentPath, editUrl))
  }

  const imagesWithoutAlt = [...document.querySelectorAll('img')].filter(image => !image.hasAttribute('alt')).length
  if (imagesWithoutAlt > 0) {
    findings.push(finding('image-alt', 'check', 'Add text alternatives to ' + imagesWithoutAlt + ' image' + (imagesWithoutAlt > 1 ? 's' : ''), 'Alt text helps screen-reader users understand meaningful images. Use alt="" for decorative images.', [
      'Open ' + documentPath + ' and find each img tag.',
      'Add a short alt description for meaningful images.',
      'For decorative images, add an empty alt attribute: alt="".',
    ], documentPath, editUrl))
  }
}

function ownerRepoHint(rootUrl: string): string {
  const parts = rootUrl.split('/')
  const owner = parts[3]
  const repo = parts[4]
  if (!owner || !repo) return 'your published site'
  return repo.toLowerCase() === (owner + '.github.io').toLowerCase()
    ? owner + '.github.io/'
    : owner + '.github.io/' + repo + '/' 
}

export function makeSampleReport(): ScanReport {
  return {
    owner: 'sample-user',
    repo: 'my-first-site',
    branch: 'main',
    publishFolder: '',
    pagesUrl: 'https://sample-user.github.io/my-first-site/',
    pagesEnabled: false,
    pagesStatus: null,
    filesCount: 3,
    scannedAt: new Date().toISOString(),
    findings: [
      finding('demo-nested-index', 'fix', 'Your homepage is inside a subfolder', 'Sample finding: the file is at my-portfolio/index.html. GitHub Pages needs index.html in the folder selected for publishing.', [
        'Open the repository and open my-portfolio/index.html.',
        'Choose the edit button, then change the file path to index.html.',
        'Save the change and wait for GitHub Pages to publish again.',
      ], 'my-portfolio/index.html'),
      finding('demo-css', 'fix', 'The CSS link points to a missing file', 'Sample finding: the page asks for styles.css but the repository contains style.css. Filenames must match exactly.', [
        'Open index.html in the repository.',
        'Change styles.css to style.css in the stylesheet link.',
        'Save and reload the published site.',
      ], 'index.html'),
      finding('demo-mobile', 'check', 'Add the mobile viewport setting', 'Sample finding: add a viewport tag so phones use the correct page width.', [
        'Open index.html and find the head section.',
        'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
        'Save and check the page at a phone-sized width.',
      ], 'index.html'),
      finding('demo-pages', 'check', 'GitHub Pages has not been turned on yet', 'Sample finding: open Pages settings, select the main branch and /(root), then save.', [
        'Open Settings, then Pages.',
        'Choose Deploy from a branch.',
        'Select main and /(root), then save.',
      ]),
    ],
  }
}
