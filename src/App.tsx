import { useState, type FormEvent, type ReactNode } from 'react'
import { analyzeRepository, makeSampleReport, type Finding, type ScanReport } from './analyzer'

type IconName = 'lens' | 'arrow' | 'github' | 'shield' | 'check' | 'warning' | 'external' | 'copy' | 'spark' | 'folder' | 'menu'

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const shared = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const }
  const shapes: Record<IconName, ReactNode> = {
    lens: <><circle cx="10.8" cy="10.8" r="6.6" /><path d="m16 16 4.6 4.6" /><path d="M8.4 10.8h4.8M10.8 8.4v4.8" /></>,
    arrow: <><path d="M5 12h13" /><path d="m13 6 6 6-6 6" /></>,
    github: <><path d="M9 19c-4.2 1.3-4.2-2.1-5.8-2.5M14.8 21v-3.2a2.8 2.8 0 0 0-.8-2.2c2.8-.3 5.7-1.4 5.7-6.2a4.8 4.8 0 0 0-1.3-3.3 4.4 4.4 0 0 0-.1-3.3s-1.1-.3-3.6 1.3a12.4 12.4 0 0 0-6.5 0C5.7 2.5 4.6 2.8 4.6 2.8a4.4 4.4 0 0 0-.1 3.3 4.8 4.8 0 0 0-1.3 3.3c0 4.8 2.9 5.9 5.7 6.2a2.8 2.8 0 0 0-.8 2.2V21" /></>,
    shield: <><path d="M12 3 20 6v5.2c0 5-3.4 8.5-8 9.8-4.6-1.3-8-4.8-8-9.8V6l8-3Z" /><path d="m8.8 12.2 2.1 2.1 4.4-4.6" /></>,
    check: <path d="m5 12.4 4.3 4.1L19 7" />,
    warning: <><path d="M12 3.4 22 20.5H2L12 3.4Z" /><path d="M12 9v4.5M12 17h.01" /></>,
    external: <><path d="M14 4h6v6" /><path d="m20 4-9 9" /><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
    spark: <><path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></>,
    folder: <><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" /><path d="M3 10h18" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  }
  return <svg {...shared}>{shapes[name]}</svg>
}

function FindingCard({ item, index, onCopy, copied }: { item: Finding; index: number; onCopy: (item: Finding) => void; copied: boolean }) {
  const isFix = item.kind === 'fix'
  const IconComponent = isFix ? Icon : Icon
  return (
    <article className={'finding-card ' + item.kind}>
      <div className="finding-topline">
        <span className={'finding-icon ' + item.kind}>
          <IconComponent name={item.kind === 'good' ? 'check' : item.kind === 'fix' ? 'warning' : 'spark'} size={17} />
        </span>
        <span className={'finding-label ' + item.kind}>
          {item.kind === 'fix' ? 'Fix this' : item.kind === 'check' ? 'Worth checking' : 'Looking good'}
        </span>
        {index === 0 && isFix && <span className="start-here">Start here</span>}
      </div>
      <h3>{item.title}</h3>
      <p className="finding-summary">{item.summary}</p>
      {item.file && <div className="file-chip"><Icon name="folder" size={14} /><code>{item.file}</code></div>}
      {item.steps && item.steps.length > 0 && (
        <ol className="fix-steps">
          {item.steps.map(step => <li key={step}>{step}</li>)}
        </ol>
      )}
      <div className="finding-actions">
        {item.href && (
          <a className="text-link" href={item.href} target="_blank" rel="noreferrer">
            Open in GitHub <Icon name="external" size={15} />
          </a>
        )}
        {item.steps && item.steps.length > 0 && (
          <button className="copy-button" onClick={() => onCopy(item)} type="button" aria-label="Copy fix steps">
            <Icon name="copy" size={15} /> {copied ? 'Copied' : 'Copy steps'}
          </button>
        )}
      </div>
    </article>
  )
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return <div className="report-stat"><strong>{value}</strong><span>{label}</span></div>
}

export default function App() {
  const [repository, setRepository] = useState('')
  const [report, setReport] = useState<ScanReport | null>(null)
  const [isScanning, setIsScanning] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!repository.trim()) {
      setError('Paste a public GitHub repository link to start.')
      return
    }
    setError('')
    setReport(null)
    setIsScanning(true)
    try {
      const result = await analyzeRepository(repository)
      setReport(result)
      window.setTimeout(() => document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The scan could not finish. Please try again.')
    } finally {
      setIsScanning(false)
    }
  }

  function showExample() {
    setError('')
    setReport(makeSampleReport())
    window.setTimeout(() => document.getElementById('report')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  async function copySteps(item: Finding) {
    if (!item.steps) return
    try {
      await navigator.clipboard.writeText(item.steps.map((step, index) => (index + 1) + '. ' + step).join('\n'))
      setCopied(item.id)
      window.setTimeout(() => setCopied(''), 1800)
    } catch {
      setCopied('')
    }
  }

  const fixCount = report?.findings.filter(item => item.kind === 'fix').length ?? 0
  const checkCount = report?.findings.filter(item => item.kind === 'check').length ?? 0
  const goodCount = report?.findings.filter(item => item.kind === 'good').length ?? 0

  return (
    <div className="site-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="LaunchLens home">
          <span className="brand-mark"><Icon name="lens" size={22} /></span>
          <span>launch<span className="brand-accent">lens</span></span>
        </a>
        <button className="mobile-menu" type="button" aria-label="Toggle navigation" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
          <Icon name="menu" />
        </button>
        <nav className={mobileMenuOpen ? 'nav-links open' : 'nav-links'} aria-label="Main navigation">
          <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How it works</a>
          <a href="#what-we-check" onClick={() => setMobileMenuOpen(false)}>What we check</a>
          <a href="#privacy" onClick={() => setMobileMenuOpen(false)}>Privacy</a>
          <a className="nav-cta" href="#checker" onClick={() => setMobileMenuOpen(false)}>Check a repo <Icon name="arrow" size={15} /></a>
        </nav>
      </header>

      <main id="home">
        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow"><span className="live-dot" /> MADE FOR YOUR FIRST DEPLOY</div>
            <h1>Get your site live.<br /><span>Know what to fix.</span></h1>
            <p className="hero-description">A calm, clear checkup for GitHub Pages. Paste a public repository link and get beginner-friendly steps for common publishing problems.</p>
            <div className="trust-row">
              <span><Icon name="github" size={16} /> GitHub Pages</span>
              <span><Icon name="shield" size={16} /> No token needed</span>
              <span><Icon name="spark" size={16} /> Fixes in plain English</span>
            </div>
          </div>

          <div className="hero-visual" aria-label="Example LaunchLens checkup">
            <div className="visual-grid" />
            <div className="visual-card">
              <div className="visual-card-head">
                <div className="visual-repo"><span className="github-dot"><Icon name="github" size={17} /></span><span><strong>my-first-website</strong><small>main · public repository</small></span></div>
                <span className="scan-status"><span className="live-dot" /> CHECKED</span>
              </div>
              <div className="visual-progress"><span /></div>
              <div className="visual-result">
                <div className="result-alert"><span className="alert-bubble"><Icon name="warning" size={18} /></span><span className="result-count">2 things to fix</span><span className="result-mini">before it goes live</span></div>
                <div className="visual-issue">
                  <span className="issue-line purple" />
                  <div><strong>Homepage is inside a folder</strong><small>Move index.html to the publishing folder</small></div>
                  <span className="issue-tag">FIX</span>
                </div>
                <div className="visual-issue">
                  <span className="issue-line amber" />
                  <div><strong>Mobile sizing is missing</strong><small>Add a viewport tag to the page head</small></div>
                  <span className="issue-tag soft">CHECK</span>
                </div>
              </div>
              <div className="visual-footer"><span className="avatar-stack"><i>1</i><i>2</i><i>3</i></span><span>Clear next steps. No guesswork.</span><Icon name="arrow" size={16} /></div>
            </div>
            <div className="float-note"><span className="float-check"><Icon name="check" size={15} /></span><span><strong>Private by design</strong><small>Your repository stays public-only</small></span></div>
            <div className="hero-orbit orbit-one" />
            <div className="hero-orbit orbit-two" />
          </div>
        </section>

        <section id="checker" className="checker-section">
          <div className="section-kicker">THE FIRST STEP IS SIMPLE</div>
          <div className="checker-heading-row">
            <div>
              <h2>Check your repository</h2>
              <p>Use the link from the GitHub repository page. It must be public.</p>
            </div>
            <div className="github-only"><Icon name="shield" size={17} /><span>No sign-in, token, or file upload</span></div>
          </div>
          <form className="repo-form" onSubmit={submit}>
            <label className="sr-only" htmlFor="repository-url">Public GitHub repository URL</label>
            <span className="input-icon"><Icon name="github" size={20} /></span>
            <input
              id="repository-url"
              type="url"
              inputMode="url"
              autoComplete="url"
              placeholder="https://github.com/your-name/your-site"
              value={repository}
              onChange={event => setRepository(event.target.value)}
              aria-describedby={error ? 'repo-error' : 'repo-hint'}
              disabled={isScanning}
            />
            <button className="scan-button" type="submit" disabled={isScanning}>
              {isScanning ? <><span className="spinner" /> Checking…</> : <>Check my site <Icon name="arrow" size={17} /></>}
            </button>
          </form>
          <div className="form-under">
            {error ? <p className="error-message" id="repo-error" role="alert">{error}</p> : <p id="repo-hint">Example format: <code>github.com/username/repository</code></p>}
            <button className="demo-button" type="button" onClick={showExample}>See a sample report <Icon name="arrow" size={14} /></button>
          </div>
          {isScanning && <div className="scan-progress" role="status"><span className="spinner dark" /> Looking at repository files and GitHub Pages settings…</div>}
        </section>

        {report && (
          <section className="report-section" id="report" aria-live="polite">
            <div className="report-heading">
              <div>
                <div className="section-kicker">{report.owner === 'sample-user' ? 'SAMPLE REPORT' : 'YOUR CHECKUP'}</div>
                <h2>{report.owner}/{report.repo}</h2>
                <p>Branch <code>{report.branch}</code> · {report.publishFolder ? '/' + report.publishFolder : '/ (root)'} · {report.filesCount} files checked · {new Date(report.scannedAt).toLocaleString()}</p>
              </div>
              <a className="site-preview-button" href={report.pagesUrl} target="_blank" rel="noreferrer">
                Open expected site <Icon name="external" size={16} />
              </a>
            </div>
            {report.owner === 'sample-user' && <div className="sample-banner"><Icon name="spark" size={17} /> This is an example only. It does not describe a real repository.</div>}
            <div className="report-overview">
              <div className="report-overview-title"><span className="overview-icon"><Icon name="lens" size={18} /></span><div><strong>Here’s what I found</strong><small>Start with the first fix. You can come back to the rest.</small></div></div>
              <div className="report-stats">
                <Stat value={fixCount} label="fix first" />
                <Stat value={checkCount} label="check" />
                <Stat value={goodCount} label="looking good" />
              </div>
            </div>
            <div className="findings-list">
              {report.findings.map((item, index) => <FindingCard key={item.id} item={item} index={index} onCopy={copySteps} copied={copied === item.id} />)}
            </div>
            <div className="report-note"><Icon name="shield" size={18} /><p><strong>What this scan can’t see:</strong> GitHub build logs and how every page looks in your browser. Use the GitHub link on a finding to confirm settings, then open the live site after the build finishes.</p></div>
          </section>
        )}

        <section className="how-section" id="how-it-works">
          <div className="section-kicker">A FRIENDLIER WAY TO DEBUG</div>
          <h2>From “why is it blank?”<br /><span>to “I know what to do.”</span></h2>
          <div className="how-grid">
            <article className="how-card"><div className="step-number">01</div><span className="how-icon purple-bg"><Icon name="github" size={20} /></span><h3>Paste your repo link</h3><p>Use any public GitHub repository. LaunchLens reads the file list and homepage source directly from GitHub.</p></article>
            <article className="how-card"><div className="step-number">02</div><span className="how-icon amber-bg"><Icon name="lens" size={20} /></span><h3>Get a focused checkup</h3><p>Find common blockers like a misplaced homepage, missing CSS files, path capitalization, or Pages settings.</p></article>
            <article className="how-card"><div className="step-number">03</div><span className="how-icon green-bg"><Icon name="check" size={20} /></span><h3>Follow one fix at a time</h3><p>Each finding explains the issue, shows the file, and gives steps you can copy or open in GitHub.</p></article>
          </div>
        </section>

        <section className="checks-section" id="what-we-check">
          <div className="checks-copy">
            <div className="section-kicker">BUILT AROUND THE FIRST LAUNCH</div>
            <h2>The small details<br />that block a first site.</h2>
            <p>LaunchLens checks a focused set of common static-site problems, then points to the part of the repository that needs attention.</p>
            <a href="#checker" className="inline-cta">Run a check <Icon name="arrow" size={16} /></a>
          </div>
          <div className="check-list">
            {[
              ['index.html', 'Is the homepage in the selected publishing folder?'],
              ['File paths', 'Do CSS, scripts, images, and icons match actual files?'],
              ['Capital letters', 'Will file names still match on GitHub’s servers?'],
              ['Mobile setup', 'Does the page declare a viewport for phone screens?'],
              ['Page basics', 'Are a title and language present in the HTML?'],
              ['Pages settings', 'Does GitHub report a Pages site for this repository?'],
            ].map(([label, description], index) => (
              <div className="check-list-row" key={label}><span className="check-list-icon">{String(index + 1).padStart(2, '0')}</span><div><strong>{label}</strong><small>{description}</small></div><Icon name="check" size={17} /></div>
            ))}
          </div>
        </section>

        <section className="privacy-section" id="privacy">
          <div className="privacy-mark"><Icon name="shield" size={25} /></div>
          <div><div className="section-kicker">YOUR PROJECT IS YOURS</div><h2>Only public repo data. No account needed.</h2><p>LaunchLens reads public repository files from GitHub’s public API in your browser. It does not ask for a password, personal access token, or private repository access.</p></div>
          <div className="privacy-badge"><Icon name="check" size={15} /> Client-side scan</div>
        </section>
      </main>

      <footer className="footer">
        <a className="brand footer-brand" href="#home"><span className="brand-mark"><Icon name="lens" size={19} /></span><span>launch<span className="brand-accent">lens</span></span></a>
        <span>Make the first deploy feel doable.</span>
        <a href="#home" className="back-top">Back to top ↑</a>
      </footer>
    </div>
  )
}
