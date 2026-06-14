import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, MutableRefObject, PointerEvent, ReactNode, SetStateAction } from 'react'
import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker'
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker'
import './App.css'

type AppId = 'code' | 'browser' | 'files' | 'terminal' | 'settings'
type ThemeName = 'dark' | 'light' | 'minecraft' | 'blue' | 'retro'
type PermissionMode =
  | 'OWNER_ONLY'
  | 'TRUSTED_PLAYERS'
  | 'PUBLIC_VIEW_ONLY'
  | 'PUBLIC_EDIT'
type FileKind = 'file' | 'directory'
type ToastKind = 'info' | 'error' | 'success'
type ProjectTemplate = 'html' | 'react'

type MineWebFile = {
  path: string
  name: string
  type: FileKind
  extension?: string
  size: number
  updatedAt: number
  content: string
}

type Project = {
  projectId: string
  projectName: string
  createdAt: number
  updatedAt: number
  entryFile: string
  description: string
  isPublished: boolean
  files: Record<string, MineWebFile>
}

type EditorSettings = {
  fontSize: number
  tabSize: number
  wordWrap: boolean
  minimap: boolean
  theme: 'dark' | 'light'
  autoSave: boolean
}

type BrowserSettings = {
  allowExternalWebsites: boolean
  allowJavaScript: boolean
  allowPopups: boolean
  allowDownloads: boolean
  defaultHome: string
  maxTabs: number
}

type ComputerSettings = {
  mcefEnabled: boolean
  theme: ThemeName
  autoSaveIntervalMs: number
  maxProjectSizeMb: number
  maxFileSizeMb: number
  permissionMode: PermissionMode
  trustedPlayers: string
  deleteDataOnBreak: boolean
  syncProjectsToServer: boolean
  allowPublicEdit: boolean
  allowAdvancedTerminal: boolean
  editor: EditorSettings
  browser: BrowserSettings
}

type OpenWindow = {
  id: string
  appId: AppId
  title: string
  x: number
  y: number
  width: number
  height: number
  zIndex: number
  minimized: boolean
  restoreBounds?: WindowBounds
}

type BrowserTab = {
  id: string
  title: string
  url: string
  history: string[]
  historyIndex: number
  reloadKey: number
}

type TerminalLine = {
  id: string
  text: string
  tone: 'input' | 'output' | 'error'
}

type EditorClipboardCommands = {
  copy: () => Promise<void>
  paste: () => Promise<void>
}

type RuntimeFilePayload = {
  path: string
  type: FileKind
  content: string
}

type RuntimeCommandResponse = {
  ok: boolean
  command?: string
  output?: string
  error?: string
  exitCode?: number
  timedOut?: boolean
  started?: boolean
  running?: boolean
  port?: number
  previewUrl?: string
}

type TrashEntry = {
  id: string
  projectId: string
  originalPath: string
  files: MineWebFile[]
  deletedAt: number
}

type Toast = {
  id: string
  kind: ToastKind
  message: string
}

type TreeNode = {
  path: string
  name: string
  type: FileKind
  children: TreeNode[]
}

type DragState = {
  id: string
  offsetX: number
  offsetY: number
}

type WindowBounds = Pick<OpenWindow, 'height' | 'width' | 'x' | 'y'>

type MonacoHost = typeof globalThis & {
  MonacoEnvironment?: {
    getWorker: (workerId: string, label: string) => Worker
  }
}

const monacoHost = globalThis as MonacoHost
monacoHost.MonacoEnvironment = {
  getWorker(workerId: string, label: string) {
    void workerId
    if (label === 'json') return new JsonWorker()
    if (label === 'css' || label === 'scss' || label === 'less') {
      return new CssWorker()
    }
    if (label === 'html' || label === 'handlebars' || label === 'razor') {
      return new HtmlWorker()
    }
    if (label === 'typescript' || label === 'javascript') return new TsWorker()
    return new EditorWorker()
  },
}

function fitWindowBounds(bounds: WindowBounds): WindowBounds {
  const maxWidth = Math.max(440, window.innerWidth - bounds.x - 18)
  const maxHeight = Math.max(320, window.innerHeight - bounds.y - 64)
  return {
    ...bounds,
    width: Math.min(bounds.width, maxWidth),
    height: Math.min(bounds.height, maxHeight),
  }
}

function maximizedWindowBounds(): WindowBounds {
  const wideDesktop = window.innerWidth > 900
  const x = wideDesktop ? 104 : 8
  const y = wideDesktop ? 14 : 8
  return {
    x,
    y,
    width: Math.max(440, window.innerWidth - x - 18),
    height: Math.max(320, window.innerHeight - y - 62),
  }
}

const STORAGE_KEY = 'mineweb-studio-state-v1'
const COMPUTER_ID_KEY = 'mineweb-studio-computer-id'

const APP_TITLES: Record<AppId, string> = {
  code: 'MineWeb Code',
  browser: 'MineWeb Browser',
  files: 'MineWeb Files',
  terminal: 'MineWeb Terminal',
  settings: 'MineWeb Settings',
}

const APP_ICONS: Record<AppId, string> = {
  code: '{}',
  browser: '◎',
  files: '▣',
  terminal: '>_',
  settings: '⚙',
}

const DEFAULT_INDEX_HTML = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MineWeb Site</title>
  <link rel="stylesheet" href="./style.css" />
</head>
<body>
  <h1>Hello MineWeb</h1>
  <p>Minecraftの中で作ったWebサイトです。</p>
  <button id="button">Click</button>
  <script src="./script.js"></script>
</body>
</html>`

const DEFAULT_STYLE_CSS = `body {
  margin: 0;
  padding: 40px;
  font-family: sans-serif;
  background: #10151f;
  color: white;
}

h1 {
  color: #6ee7ff;
}

button {
  padding: 12px 20px;
  border: none;
  border-radius: 8px;
  cursor: pointer;
}`

const DEFAULT_SCRIPT_JS = `const button = document.getElementById("button");

button.addEventListener("click", () => {
  alert("Hello from Minecraft!");
});`

const REACT_INDEX_HTML = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MineWeb React App</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/main.jsx"></script>
</body>
</html>`

const REACT_MAIN_JSX = `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./style.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`

const REACT_APP_JSX = `import { useState } from "react";

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="app">
      <section className="hero">
        <p className="eyebrow">MineWeb React</p>
        <h1>Minecraft の中で React を動かす</h1>
        <p>
          このプロジェクトは Vite + React テンプレートです。
          Terminalで npm install のあと npm run dev を実行してください。
        </p>
        <button onClick={() => setCount((value) => value + 1)}>
          Count {count}
        </button>
      </section>
    </main>
  );
}`

const REACT_STYLE_CSS = `:root {
  color: #eef6ff;
  background: #10151f;
  font-family: Inter, system-ui, sans-serif;
}

body {
  margin: 0;
}

.app {
  align-items: center;
  display: grid;
  min-height: 100vh;
  padding: 40px;
}

.hero {
  max-width: 720px;
}

.eyebrow {
  color: #8df0ad;
  font-weight: 800;
  letter-spacing: 0;
  text-transform: uppercase;
}

h1 {
  font-size: 48px;
  line-height: 1.05;
  margin: 0 0 18px;
}

p {
  color: #c6d3e1;
  font-size: 18px;
  line-height: 1.7;
}

button {
  background: #69d2ff;
  border: 0;
  border-radius: 8px;
  color: #061018;
  cursor: pointer;
  font-weight: 800;
  min-height: 42px;
  padding: 0 18px;
}`

const REACT_VITE_CONFIG_JS = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
  },
});`

const REACT_README_MD = `# MineWeb React Project

Terminalで以下を実行します。

\`\`\`bash
npm install
npm run dev
\`\`\`

SettingsでAdvanced TerminalをONにしてから使ってください。
`

const RUNTIME_COMMANDS = new Set(['node', 'npm', 'npx', 'pnpm', 'yarn'])

const DEFAULT_SETTINGS: ComputerSettings = {
  mcefEnabled: true,
  theme: 'dark',
  autoSaveIntervalMs: 1000,
  maxProjectSizeMb: 20,
  maxFileSizeMb: 1,
  permissionMode: 'OWNER_ONLY',
  trustedPlayers: '',
  deleteDataOnBreak: false,
  syncProjectsToServer: true,
  allowPublicEdit: false,
  allowAdvancedTerminal: false,
  editor: {
    fontSize: 14,
    tabSize: 2,
    wordWrap: true,
    minimap: true,
    theme: 'dark',
    autoSave: true,
  },
  browser: {
    allowExternalWebsites: true,
    allowJavaScript: true,
    allowPopups: false,
    allowDownloads: false,
    defaultHome: 'mineweb://home',
    maxTabs: 5,
  },
}

const desktopApps: AppId[] = ['code', 'browser', 'files', 'terminal', 'settings']

function createId(prefix: string) {
  const cryptoId = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)
  return `${prefix}-${cryptoId}`
}

function timestamp() {
  return Date.now()
}

function normalizePath(input: string) {
  const cleaned = input.replace(/\\/g, '/').replace(/^\/+/, '').trim()
  const segments = cleaned.split('/').filter((segment) => segment && segment !== '.')
  if (segments.some((segment) => segment === '..')) {
    throw new Error('パストラバーサルは禁止されています。')
  }
  return segments.join('/')
}

function extensionFor(path: string) {
  const name = path.split('/').pop() ?? path
  const index = name.lastIndexOf('.')
  return index > -1 ? name.slice(index + 1).toLowerCase() : undefined
}

function languageFor(path: string) {
  const ext = extensionFor(path)
  if (ext === 'html') return 'html'
  if (ext === 'css') return 'css'
  if (ext === 'js' || ext === 'jsx') return 'javascript'
  if (ext === 'ts' || ext === 'tsx') return 'typescript'
  if (ext === 'json') return 'json'
  if (ext === 'md') return 'markdown'
  return 'plaintext'
}

function nameFor(path: string) {
  return path.split('/').filter(Boolean).pop() ?? path
}

function parentPath(path: string) {
  const parts = path.split('/').filter(Boolean)
  parts.pop()
  return parts.join('/')
}

function joinPath(folder: string, name: string) {
  return normalizePath([folder, name].filter(Boolean).join('/'))
}

async function writeClipboardText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // Fall through to the legacy copy path.
    }
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', 'true')
  textarea.style.left = '-9999px'
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()
  const copied = document.execCommand('copy')
  document.body.removeChild(textarea)
  if (!copied) throw new Error('Clipboard write failed.')
}

async function readClipboardText() {
  if (!navigator.clipboard?.readText) return ''
  return navigator.clipboard.readText()
}

function editorClipboardText(editor: monaco.editor.IStandaloneCodeEditor) {
  const model = editor.getModel()
  if (!model) return ''
  const selection = editor.getSelection()
  return selection && !selection.isEmpty()
    ? model.getValueInRange(selection)
    : editor.getValue()
}

function typeIntoEditor(editor: monaco.editor.IStandaloneCodeEditor, text: string) {
  if (!text) return
  editor.trigger('clipboard', 'type', { text })
}

async function copyFromEditor(editor: monaco.editor.IStandaloneCodeEditor) {
  await writeClipboardText(editorClipboardText(editor))
  editor.focus()
}

async function pasteIntoEditorFromClipboard(editor: monaco.editor.IStandaloneCodeEditor) {
  const text = await readClipboardText()
  typeIntoEditor(editor, text)
  editor.focus()
}

function createFile(path: string, type: FileKind, content = ''): MineWebFile {
  const normalized = normalizePath(path)
  return {
    path: normalized,
    name: nameFor(normalized),
    type,
    extension: type === 'file' ? extensionFor(normalized) : undefined,
    size: new Blob([content]).size,
    updatedAt: timestamp(),
    content,
  }
}

function packageNameFor(projectName: string) {
  return projectName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'mineweb-site'
}

function createReactPackageJson(projectName: string) {
  return `${JSON.stringify({
    name: packageNameFor(projectName),
    private: true,
    version: '0.0.0',
    type: 'module',
    scripts: {
      dev: 'vite --host 127.0.0.1',
      build: 'vite build',
      preview: 'vite preview --host 127.0.0.1',
    },
    dependencies: {
      react: 'latest',
      'react-dom': 'latest',
    },
    devDependencies: {
      '@vitejs/plugin-react': 'latest',
      vite: 'latest',
    },
  }, null, 2)}\n`
}

function createProject(projectName: string, template: ProjectTemplate = 'html'): Project {
  const projectId = createId('project')
  const now = timestamp()
  const files: Record<string, MineWebFile> = template === 'react'
    ? {
        'index.html': createFile('index.html', 'file', REACT_INDEX_HTML),
        'package.json': createFile('package.json', 'file', createReactPackageJson(projectName)),
        'vite.config.js': createFile('vite.config.js', 'file', REACT_VITE_CONFIG_JS),
        'README.md': createFile('README.md', 'file', REACT_README_MD),
        src: createFile('src', 'directory'),
        'src/App.jsx': createFile('src/App.jsx', 'file', REACT_APP_JSX),
        'src/main.jsx': createFile('src/main.jsx', 'file', REACT_MAIN_JSX),
        'src/style.css': createFile('src/style.css', 'file', REACT_STYLE_CSS),
      }
    : {
        'index.html': createFile('index.html', 'file', DEFAULT_INDEX_HTML),
        'style.css': createFile('style.css', 'file', DEFAULT_STYLE_CSS),
        'script.js': createFile('script.js', 'file', DEFAULT_SCRIPT_JS),
        assets: createFile('assets', 'directory'),
      }
  return {
    projectId,
    projectName,
    createdAt: now,
    updatedAt: now,
    entryFile: 'index.html',
    description: template === 'react' ? 'Vite + React project' : '',
    isPublished: false,
    files,
  }
}

function initialComputerId() {
  const queryId = new URLSearchParams(window.location.search).get('computerId')
  if (queryId) {
    localStorage.setItem(COMPUTER_ID_KEY, queryId)
    return queryId
  }
  const existing = localStorage.getItem(COMPUTER_ID_KEY)
  if (existing) return existing
  const id = createId('computer')
  localStorage.setItem(COMPUTER_ID_KEY, id)
  return id
}

function usePersistentState<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(() => {
    const stored = localStorage.getItem(key)
    if (!stored) return initialValue
    try {
      return JSON.parse(stored) as T
    } catch {
      return initialValue
    }
  })

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])

  return [value, setValue] as const
}

function buildTree(files: Record<string, MineWebFile>) {
  const root: TreeNode = { path: '', name: 'root', type: 'directory', children: [] }
  const entries = Object.values(files).sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
    return a.path.localeCompare(b.path)
  })

  for (const file of entries) {
    const parts = file.path.split('/').filter(Boolean)
    let current = root
    let accumulated = ''
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index]
      accumulated = joinPath(accumulated, part)
      const existing = current.children.find((child) => child.path === accumulated)
      if (existing) {
        current = existing
        continue
      }
      const isLeaf = index === parts.length - 1
      const node: TreeNode = {
        path: accumulated,
        name: part,
        type: isLeaf ? file.type : 'directory',
        children: [],
      }
      current.children.push(node)
      current = node
    }
  }

  return root.children
}

function isExternalUrl(url: string) {
  return /^https?:\/\//i.test(url)
}

function readableDate(value: number) {
  return new Intl.DateTimeFormat('ja-JP', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(value)
}

function App() {
  const [computerId] = useState(initialComputerId)
  const storagePrefix = `${STORAGE_KEY}:${computerId}`
  const [projects, setProjects] = usePersistentState<Project[]>(
    `${storagePrefix}:projects`,
    [createProject('my-project')],
  )
  const [settings, setSettings] = usePersistentState<ComputerSettings>(
    `${storagePrefix}:settings`,
    DEFAULT_SETTINGS,
  )
  const [currentProjectId, setCurrentProjectId] = usePersistentState<string>(
    `${storagePrefix}:current-project`,
    projects[0]?.projectId ?? '',
  )
  const [activeFilePath, setActiveFilePath] = usePersistentState<string>(
    `${storagePrefix}:active-file`,
    'index.html',
  )
  const [openFileTabs, setOpenFileTabs] = usePersistentState<string[]>(
    `${storagePrefix}:open-file-tabs`,
    ['index.html'],
  )
  const [trash, setTrash] = usePersistentState<TrashEntry[]>(
    `${storagePrefix}:trash`,
    [],
  )
  const [windows, setWindows] = useState<OpenWindow[]>(() => [
    {
      id: createId('window'),
      appId: 'code',
      title: APP_TITLES.code,
      ...fitWindowBounds({
        x: 360,
        y: 52,
        width: 1220,
        height: 720,
      }),
      zIndex: 2,
      minimized: false,
    },
    {
      id: createId('window'),
      appId: 'browser',
      title: APP_TITLES.browser,
      ...fitWindowBounds({
        x: 118,
        y: 48,
        width: 1120,
        height: 700,
      }),
      zIndex: 1,
      minimized: false,
    },
  ])
  const [activeWindowId, setActiveWindowId] = useState<string | null>(windows[0]?.id ?? null)
  const [browserTabs, setBrowserTabs] = usePersistentState<BrowserTab[]>(
    `${storagePrefix}:browser-tabs`,
    [
      {
        id: createId('tab'),
        title: 'Home',
        url: 'mineweb://home',
        history: ['mineweb://home'],
        historyIndex: 0,
        reloadKey: 0,
      },
    ],
  )
  const [activeBrowserTabId, setActiveBrowserTabId] = usePersistentState<string>(
    `${storagePrefix}:active-browser-tab`,
    browserTabs[0]?.id ?? '',
  )
  const [terminalCwd, setTerminalCwd] = useState('')
  const [terminalAtHome, setTerminalAtHome] = useState(false)
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([
    {
      id: createId('line'),
      tone: 'output',
      text: 'MineWeb Terminal ready. Type "help" to see commands.',
    },
  ])
  const [toasts, setToasts] = useState<Toast[]>([])
  const zIndexRef = useRef(4)

  const currentProject = useMemo(
    () => projects.find((project) => project.projectId === currentProjectId) ?? projects[0],
    [currentProjectId, projects],
  )

  const terminalPrompt = useMemo(() => {
    if (terminalAtHome || !currentProject) return 'mineweb:~$'
    return `mineweb:~/${currentProject.projectName}${terminalCwd ? `/${terminalCwd}` : ''}$`
  }, [currentProject, terminalAtHome, terminalCwd])

  useEffect(() => {
    if (projects[0] && !projects.some((project) => project.projectId === currentProjectId)) {
      const fallback = projects[0]
      const firstFile = fallback.files[fallback.entryFile]?.type === 'file'
        ? fallback.entryFile
        : Object.values(fallback.files)
          .filter((file) => file.type === 'file')
          .sort((a, b) => a.path.localeCompare(b.path))[0]?.path ?? ''
      setCurrentProjectId(fallback.projectId)
      setActiveFilePath(firstFile)
      setOpenFileTabs(firstFile ? [firstFile] : [])
    }
  }, [currentProjectId, projects, setActiveFilePath, setCurrentProjectId, setOpenFileTabs])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  const showToast = (message: string, kind: ToastKind = 'info') => {
    const id = createId('toast')
    setToasts((items) => [...items, { id, kind, message }])
    window.setTimeout(() => {
      setToasts((items) => items.filter((toast) => toast.id !== id))
    }, 2800)
  }

  const updateCurrentProject = (updater: (project: Project) => Project) => {
    if (!currentProject) return
    setProjects((items) =>
      items.map((project) =>
        project.projectId === currentProject.projectId ? updater(project) : project,
      ),
    )
  }

  const updateFileContent = (path: string, content: string) => {
    const byteSize = new Blob([content]).size
    const maxBytes = settings.maxFileSizeMb * 1024 * 1024
    if (byteSize > maxBytes) {
      showToast('ファイルサイズ上限を超えています。', 'error')
      return
    }
    updateCurrentProject((project) => {
      const file = project.files[path]
      if (!file || file.type !== 'file') return project
      return {
        ...project,
        updatedAt: timestamp(),
        files: {
          ...project.files,
          [path]: {
            ...file,
            content,
            size: byteSize,
            updatedAt: timestamp(),
          },
        },
      }
    })
  }

  const saveFile = (path: string) => {
    if (!currentProject?.files[path]) {
      showToast('ファイルの保存に失敗しました。もう一度保存してください。', 'error')
      return
    }
    updateCurrentProject((project) => ({
      ...project,
      updatedAt: timestamp(),
      files: {
        ...project.files,
        [path]: {
          ...project.files[path],
          updatedAt: timestamp(),
        },
      },
    }))
    showToast(`${path} を保存しました。`, 'success')
  }

  const openFile = (path: string) => {
    if (!currentProject?.files[path] || currentProject.files[path].type !== 'file') return
    setActiveFilePath(path)
    setOpenFileTabs((tabs) => (tabs.includes(path) ? tabs : [...tabs, path]))
    openApp('code')
  }

  const firstEditableFile = (project: Project) => {
    if (project.files[project.entryFile]?.type === 'file') return project.entryFile
    return Object.values(project.files)
      .filter((file) => file.type === 'file')
      .sort((a, b) => a.path.localeCompare(b.path))[0]?.path ?? ''
  }

  const activateProject = (project: Project) => {
    const firstFile = firstEditableFile(project)
    setCurrentProjectId(project.projectId)
    setActiveFilePath(firstFile)
    setOpenFileTabs(firstFile ? [firstFile] : [])
    setTerminalAtHome(false)
    setTerminalCwd('')
  }

  const selectProject = (projectId: string) => {
    const project = projects.find((item) => item.projectId === projectId)
    if (!project) return
    activateProject(project)
    showToast(`${project.projectName} に切り替えました。`)
  }

  const createProjectFromPrompt = (template: ProjectTemplate = 'html') => {
    const suggestedName = template === 'react'
      ? `react-project-${projects.length + 1}`
      : `project-${projects.length + 1}`
    const name = prompt('プロジェクト名', suggestedName)
    if (!name?.trim()) return
    const project = createProject(name.trim(), template)
    setProjects((items) => [...items, project])
    activateProject(project)
    showToast(`${project.projectName} を作成しました。`, 'success')
  }

  const createReactProjectFromPrompt = () => createProjectFromPrompt('react')

  const renameProject = (projectId: string) => {
    const target = projects.find((project) => project.projectId === projectId)
    if (!target) return
    const nextName = prompt('プロジェクト名', target.projectName)
    if (!nextName?.trim()) return
    setProjects((items) =>
      items.map((project) =>
        project.projectId === projectId
          ? { ...project, projectName: nextName.trim(), updatedAt: timestamp() }
          : project,
      ),
    )
    showToast('プロジェクト名を変更しました。', 'success')
  }

  const duplicateProject = (projectId: string) => {
    const source = projects.find((project) => project.projectId === projectId)
    if (!source) return
    const copyId = createId('project')
    const now = timestamp()
    const copy: Project = {
      ...source,
      projectId: copyId,
      projectName: `${source.projectName}-copy`,
      createdAt: now,
      updatedAt: now,
      files: Object.fromEntries(
        Object.entries(source.files).map(([path, file]) => [
          path,
          { ...file, updatedAt: now },
        ]),
      ),
    }
    setProjects((items) => [...items, copy])
    activateProject(copy)
    showToast('プロジェクトを複製しました。', 'success')
  }

  const deleteProject = (projectId: string) => {
    if (projects.length <= 1) {
      showToast('最後のプロジェクトは削除できません。', 'error')
      return
    }
    const target = projects.find((project) => project.projectId === projectId)
    if (!target || !confirm(`${target.projectName} を削除しますか？`)) return
    const remaining = projects.filter((project) => project.projectId !== projectId)
    setProjects(remaining)
    setTrash((items) => items.filter((entry) => entry.projectId !== projectId))
    if (currentProjectId === projectId) {
      if (remaining[0]) {
        activateProject(remaining[0])
      } else {
        setCurrentProjectId('')
        setActiveFilePath('')
        setOpenFileTabs([])
      }
    }
    showToast('プロジェクトを削除しました。')
  }

  const createPathFromPrompt = (type: FileKind) => {
    const label = type === 'file' ? '新規ファイル' : '新規フォルダ'
    const suggested = type === 'file' ? 'assets/app.js' : 'assets/images'
    const answer = prompt(`${label}のパス`, suggested)
    if (!answer?.trim() || !currentProject) return
    try {
      const path = normalizePath(answer)
      if (!path) return
      if (currentProject.files[path]) {
        showToast('同じパスが既に存在します。', 'error')
        return
      }
      updateCurrentProject((project) => ({
        ...project,
        updatedAt: timestamp(),
        files: {
          ...project.files,
          [path]: createFile(path, type),
        },
      }))
      if (type === 'file') openFile(path)
      showToast(`${path} を作成しました。`, 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '作成できませんでした。', 'error')
    }
  }

  const collectPathFiles = (project: Project, path: string) => {
    const prefix = `${path}/`
    return Object.values(project.files).filter(
      (file) => file.path === path || file.path.startsWith(prefix),
    )
  }

  const deletePath = (path: string) => {
    if (!currentProject?.files[path]) return
    const filesToDelete = collectPathFiles(currentProject, path)
    updateCurrentProject((project) => {
      const nextFiles = { ...project.files }
      for (const file of filesToDelete) {
        delete nextFiles[file.path]
      }
      return { ...project, updatedAt: timestamp(), files: nextFiles }
    })
    setTrash((items) => [
      {
        id: createId('trash'),
        projectId: currentProject.projectId,
        originalPath: path,
        files: filesToDelete,
        deletedAt: timestamp(),
      },
      ...items,
    ])
    setOpenFileTabs((tabs) => tabs.filter((tab) => !filesToDelete.some((file) => file.path === tab)))
    if (filesToDelete.some((file) => file.path === activeFilePath)) {
      setActiveFilePath(currentProject.entryFile)
    }
    showToast('ゴミ箱へ移動しました。')
  }

  const restoreTrash = (entryId: string) => {
    const entry = trash.find((item) => item.id === entryId)
    if (!entry) return
    setProjects((items) =>
      items.map((project) => {
        if (project.projectId !== entry.projectId) return project
        const files = { ...project.files }
        for (const file of entry.files) {
          files[file.path] = file
        }
        return { ...project, updatedAt: timestamp(), files }
      }),
    )
    setTrash((items) => items.filter((item) => item.id !== entryId))
    showToast(`${entry.originalPath} を復元しました。`, 'success')
  }

  const renamePath = (path: string) => {
    if (!currentProject?.files[path]) return
    const nextName = prompt('新しい名前', nameFor(path))
    if (!nextName?.trim()) return
    try {
      const destination = joinPath(parentPath(path), nextName.trim())
      movePathInternal(path, destination, 'rename')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '名前変更に失敗しました。', 'error')
    }
  }

  const movePath = (path: string) => {
    if (!currentProject?.files[path]) return
    const destinationFolder = prompt('移動先フォルダ', parentPath(path))
    if (destinationFolder === null) return
    try {
      const destination = joinPath(normalizePath(destinationFolder), nameFor(path))
      movePathInternal(path, destination, 'move')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '移動に失敗しました。', 'error')
    }
  }

  const copyPath = (path: string) => {
    if (!currentProject?.files[path]) return
    const destinationFolder = prompt('コピー先フォルダ', parentPath(path))
    if (destinationFolder === null) return
    try {
      const destination = joinPath(normalizePath(destinationFolder), nameFor(path))
      copyPathInternal(path, destination)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'コピーに失敗しました。', 'error')
    }
  }

  const duplicatePath = (path: string) => {
    if (!currentProject?.files[path]) return
    const baseName = nameFor(path)
    const destination = joinPath(parentPath(path), `${baseName}-copy`)
    copyPathInternal(path, destination)
  }

  const movePathInternal = (source: string, destination: string, mode: 'rename' | 'move') => {
    if (!currentProject) return
    if (source === destination) return
    if (currentProject.files[destination]) {
      showToast('移動先に同名の項目があります。', 'error')
      return
    }
    const sourceItems = collectPathFiles(currentProject, source)
    updateCurrentProject((project) => {
      const nextFiles = { ...project.files }
      for (const file of sourceItems) {
        delete nextFiles[file.path]
      }
      for (const file of sourceItems) {
        const nextPath = file.path === source ? destination : file.path.replace(`${source}/`, `${destination}/`)
        nextFiles[nextPath] = {
          ...file,
          path: nextPath,
          name: nameFor(nextPath),
          extension: file.type === 'file' ? extensionFor(nextPath) : undefined,
          updatedAt: timestamp(),
        }
      }
      return { ...project, updatedAt: timestamp(), files: nextFiles }
    })
    setOpenFileTabs((tabs) =>
      tabs.map((tab) => (tab === source ? destination : tab.replace(`${source}/`, `${destination}/`))),
    )
    if (activeFilePath === source || activeFilePath.startsWith(`${source}/`)) {
      setActiveFilePath(activeFilePath === source ? destination : activeFilePath.replace(`${source}/`, `${destination}/`))
    }
    showToast(mode === 'rename' ? '名前を変更しました。' : '移動しました。', 'success')
  }

  const copyPathInternal = (source: string, destination: string) => {
    if (!currentProject) return
    if (currentProject.files[destination]) {
      showToast('コピー先に同名の項目があります。', 'error')
      return
    }
    const sourceItems = collectPathFiles(currentProject, source)
    updateCurrentProject((project) => {
      const nextFiles = { ...project.files }
      for (const file of sourceItems) {
        const nextPath = file.path === source ? destination : file.path.replace(`${source}/`, `${destination}/`)
        nextFiles[nextPath] = {
          ...file,
          path: nextPath,
          name: nameFor(nextPath),
          extension: file.type === 'file' ? extensionFor(nextPath) : undefined,
          updatedAt: timestamp(),
        }
      }
      return { ...project, updatedAt: timestamp(), files: nextFiles }
    })
    showToast('コピーしました。', 'success')
  }

  const openApp = (appId: AppId) => {
    const existing = windows.find((windowItem) => windowItem.appId === appId)
    const nextZ = zIndexRef.current + 1
    zIndexRef.current = nextZ
    if (existing) {
      setWindows((items) =>
        items.map((windowItem) =>
          windowItem.id === existing.id
            ? { ...windowItem, minimized: false, zIndex: nextZ }
            : windowItem,
        ),
      )
      setActiveWindowId(existing.id)
      return
    }
    const cascade = windows.length * 34
    const defaults: Record<AppId, Pick<OpenWindow, 'width' | 'height'>> = {
      code: { width: 1220, height: 720 },
      browser: { width: 1120, height: 700 },
      files: { width: 920, height: 620 },
      terminal: { width: 860, height: 480 },
      settings: { width: 900, height: 660 },
    }
    const bounds = fitWindowBounds({
      x: 54 + cascade,
      y: 46 + cascade,
      width: defaults[appId].width,
      height: defaults[appId].height,
    })
    const windowItem: OpenWindow = {
      id: createId('window'),
      appId,
      title: APP_TITLES[appId],
      ...bounds,
      zIndex: nextZ,
      minimized: false,
    }
    setWindows((items) => [...items, windowItem])
    setActiveWindowId(windowItem.id)
  }

  const focusWindow = (id: string) => {
    const nextZ = zIndexRef.current + 1
    zIndexRef.current = nextZ
    setActiveWindowId(id)
    setWindows((items) =>
      items.map((windowItem) =>
        windowItem.id === id ? { ...windowItem, zIndex: nextZ, minimized: false } : windowItem,
      ),
    )
  }

  const closeWindow = (id: string) => {
    setWindows((items) => items.filter((windowItem) => windowItem.id !== id))
    if (activeWindowId === id) setActiveWindowId(null)
  }

  const minimizeWindow = (id: string) => {
    setWindows((items) =>
      items.map((windowItem) =>
        windowItem.id === id ? { ...windowItem, minimized: true } : windowItem,
      ),
    )
    if (activeWindowId === id) setActiveWindowId(null)
  }

  const toggleMaximizeWindow = (id: string) => {
    const nextZ = zIndexRef.current + 1
    zIndexRef.current = nextZ
    setActiveWindowId(id)
    setWindows((items) =>
      items.map((windowItem) => {
        if (windowItem.id !== id) return windowItem
        if (windowItem.restoreBounds) {
          return {
            ...windowItem,
            ...windowItem.restoreBounds,
            minimized: false,
            restoreBounds: undefined,
            zIndex: nextZ,
          }
        }
        return {
          ...windowItem,
          ...maximizedWindowBounds(),
          minimized: false,
          restoreBounds: {
            x: windowItem.x,
            y: windowItem.y,
            width: windowItem.width,
            height: windowItem.height,
          },
          zIndex: nextZ,
        }
      }),
    )
  }

  const moveWindow = (id: string, x: number, y: number) => {
    setWindows((items) =>
      items.map((windowItem) =>
        windowItem.id === id
          ? {
              ...windowItem,
              restoreBounds: undefined,
              x: Math.max(8, Math.min(window.innerWidth - 220, x)),
              y: Math.max(8, Math.min(window.innerHeight - 88, y)),
            }
          : windowItem,
      ),
    )
  }

  const activeBrowserTab = useMemo(
    () => browserTabs.find((tab) => tab.id === activeBrowserTabId) ?? browserTabs[0],
    [activeBrowserTabId, browserTabs],
  )

  const navigateBrowser = (tabId: string, rawUrl: string, pushHistory = true) => {
    const url = (typeof rawUrl === 'string' ? rawUrl.trim() : '') || settings.browser.defaultHome
    if (isExternalUrl(url) && !settings.browser.allowExternalWebsites) {
      showToast('このワールドでは外部サイトの閲覧が無効です。', 'error')
      navigateBrowser(tabId, 'mineweb://blocked', true)
      return
    }
    setBrowserTabs((tabs) =>
      tabs.map((tab) => {
        if (tab.id !== tabId) return tab
        const history = pushHistory ? [...tab.history.slice(0, tab.historyIndex + 1), url] : tab.history
        const historyIndex = pushHistory ? history.length - 1 : tab.historyIndex
        return {
          ...tab,
          url,
          title: titleForUrl(url, currentProject),
          history,
          historyIndex,
          reloadKey: tab.reloadKey + (pushHistory ? 0 : 1),
        }
      }),
    )
  }

  const createBrowserTab = (url = settings.browser.defaultHome) => {
    const nextUrl = typeof url === 'string' ? url : settings.browser.defaultHome
    if (browserTabs.length >= settings.browser.maxTabs) {
      showToast(`タブは最大 ${settings.browser.maxTabs} 個までです。`, 'error')
      return
    }
    const tab: BrowserTab = {
      id: createId('tab'),
      title: titleForUrl(nextUrl, currentProject),
      url: nextUrl,
      history: [nextUrl],
      historyIndex: 0,
      reloadKey: 0,
    }
    setBrowserTabs((tabs) => [...tabs, tab])
    setActiveBrowserTabId(tab.id)
  }

  const closeBrowserTab = (tabId: string) => {
    const closingIndex = browserTabs.findIndex((tab) => tab.id === tabId)
    if (closingIndex < 0) return
    const nextTabs = browserTabs.filter((tab) => tab.id !== tabId)
    setBrowserTabs(nextTabs)
    if (activeBrowserTabId === tabId || !nextTabs.some((tab) => tab.id === activeBrowserTabId)) {
      setActiveBrowserTabId(nextTabs[Math.min(closingIndex, nextTabs.length - 1)]?.id ?? '')
    }
  }

  const stepBrowserHistory = (direction: -1 | 1) => {
    if (!activeBrowserTab) return
    const nextIndex = activeBrowserTab.historyIndex + direction
    if (nextIndex < 0 || nextIndex >= activeBrowserTab.history.length) return
    const nextUrl = activeBrowserTab.history[nextIndex]
    setBrowserTabs((tabs) =>
      tabs.map((tab) =>
        tab.id === activeBrowserTab.id
          ? {
              ...tab,
              url: nextUrl,
              title: titleForUrl(nextUrl, currentProject),
              historyIndex: nextIndex,
            }
          : tab,
      ),
    )
  }

  const previewCurrentProject = () => {
    if (!currentProject || !activeBrowserTab) return
    const url = `mineweb://project/${currentProject.projectId}/${currentProject.entryFile}`
    openApp('browser')
    navigateBrowser(activeBrowserTab.id, url)
  }

  const appendTerminal = (text: string, tone: TerminalLine['tone'] = 'output') => {
    setTerminalLines((lines) => [...lines, { id: createId('line'), text, tone }])
  }

  const runtimeFilesFor = (project: Project): RuntimeFilePayload[] =>
    Object.values(project.files).map((file) => ({
      path: file.path,
      type: file.type,
      content: file.content,
    }))

  const requestRuntime = async (
    endpoint: 'run' | 'status' | 'stop',
    project: Project,
    commandLine = '',
  ): Promise<RuntimeCommandResponse> => {
    const response = await fetch(`/api/runtime/${endpoint}`, {
      body: JSON.stringify({
        allowRuntime: settings.allowAdvancedTerminal,
        commandLine,
        files: endpoint === 'run' ? runtimeFilesFor(project) : [],
        projectId: project.projectId,
        projectName: project.projectName,
      }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    })
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      throw new Error('MineWeb Runtime bridgeに接続できません。Minecraft内のMineWeb PCから開いてください。')
    }
    const body = await response.json() as RuntimeCommandResponse
    if (!response.ok) {
      throw new Error(body.error || 'Runtime request failed.')
    }
    return body
  }

  const appendRuntimeResponse = (response: RuntimeCommandResponse) => {
    const output = response.output?.trim()
    const failed = response.ok === false || Boolean(response.error)
    if (output) appendTerminal(output, failed ? 'error' : 'output')
    if (response.error && response.error !== output) appendTerminal(response.error, 'error')
    if (response.timedOut) appendTerminal('Command timed out.', 'error')
    if (typeof response.exitCode === 'number' && response.exitCode !== 0 && !response.started) {
      appendTerminal(`Exit code: ${response.exitCode}`, 'error')
    }
    if (response.previewUrl) {
      appendTerminal(`Dev server: ${response.previewUrl}`)
      if (settings.browser.allowExternalWebsites) {
        createBrowserTab(response.previewUrl)
      }
    }
  }

  const createNpmPackageJson = (project: Project) => {
    return `${JSON.stringify({
      name: packageNameFor(project.projectName),
      private: true,
      version: '0.0.0',
      type: 'module',
      scripts: {
        dev: 'vite --host 127.0.0.1',
        build: 'vite build',
        preview: 'vite preview --host 127.0.0.1',
      },
      devDependencies: {
        vite: 'latest',
      },
    }, null, 2)}\n`
  }

  const runTerminalCommand = async (commandLine: string) => {
    appendTerminal(`${terminalPrompt} ${commandLine}`, 'input')
    const [command = '', ...args] = commandLine.trim().split(/\s+/)
    if (!command) return
    const project = currentProject
    if (!project) {
      appendTerminal('No project selected.', 'error')
      return
    }
    const resolve = (value = '') => normalizePath(value.startsWith('/') ? value.slice(1) : joinPath(terminalCwd, value))
    const ensureProjectDirectory = () => {
      if (!terminalAtHome) return true
      appendTerminal('ホームではプロジェクト一覧だけ操作できます。cd <project-name> でプロジェクトに入ってください。', 'error')
      return false
    }
    const resolveCdTarget = (value: string) => {
      const raw = value.trim()
      if (!raw || raw === '.' || raw === './') return terminalCwd
      const base = raw.startsWith('/') ? [] : terminalCwd.split('/').filter(Boolean)
      const parts = raw.replace(/\\/g, '/').replace(/^\/+/, '').split('/')
      for (const part of parts) {
        if (!part || part === '.') continue
        if (part === '..') {
          if (base.length === 0) return null
          base.pop()
        } else {
          base.push(part)
        }
      }
      return base.join('/')
    }
    const createTerminalProject = (name: string, template: ProjectTemplate) => {
      const next = createProject(name, template)
      setProjects((items) => [...items, next])
      activateProject(next)
      appendTerminal(`Created ${template === 'react' ? 'React ' : ''}project ${name}.`)
      if (template === 'react') {
        appendTerminal('Next: SettingsでAdvanced TerminalをONにして、npm install → npm run dev を実行してください。')
      }
    }
    const parseProjectTemplate = (values: string[]): ProjectTemplate =>
      values.some((value) => value === 'react' || value === '--react') ? 'react' : 'html'
    const parseProjectName = (values: string[], template: ProjectTemplate) => {
      const name = values.find(
        (value) => !['html', '--html', 'react', '--react'].includes(value),
      )
      return name || `${template === 'react' ? 'react-project' : 'project'}-${projects.length + 1}`
    }

    try {
      if (command === 'help') {
        appendTerminal('help clear ls cd home pwd cat touch mkdir rm rename open preview new-project create-react new-react list-projects init-npm npm node npx pnpm yarn runtime-status runtime-stop')
      } else if (command === 'init-npm') {
        if (!ensureProjectDirectory()) return
        const content = createNpmPackageJson(project)
        updateCurrentProject((item) => ({
          ...item,
          files: {
            ...item.files,
            'package.json': createFile('package.json', 'file', content),
          },
          updatedAt: timestamp(),
        }))
        setOpenFileTabs((tabs) => (tabs.includes('package.json') ? tabs : [...tabs, 'package.json']))
        setActiveFilePath('package.json')
        appendTerminal('Created package.json. Next: enable Advanced Terminal, then run npm install and npm run dev.')
      } else if (command === 'runtime-status') {
        if (!ensureProjectDirectory()) return
        appendRuntimeResponse(await requestRuntime('status', project))
      } else if (command === 'runtime-stop') {
        if (!ensureProjectDirectory()) return
        appendRuntimeResponse(await requestRuntime('stop', project))
      } else if (RUNTIME_COMMANDS.has(command)) {
        if (!ensureProjectDirectory()) return
        if (!settings.allowAdvancedTerminal) {
          appendTerminal('Advanced Terminal is disabled. SettingsでAdvanced TerminalをONにしてください。', 'error')
          return
        }
        appendTerminal('Syncing project files to MineWeb Runtime...')
        appendRuntimeResponse(await requestRuntime('run', project, commandLine))
      } else if (command === 'clear') {
        setTerminalLines([])
      } else if (command === 'pwd') {
        appendTerminal(terminalAtHome ? '~' : `~/${project.projectName}${terminalCwd ? `/${terminalCwd}` : ''}`)
      } else if (command === 'ls') {
        const target = args.join(' ')
        if (terminalAtHome) {
          appendTerminal(projects.map((item) => `${item.projectName}/`).join('  ') || '(empty)')
          return
        }
        if (target === '~' || target === 'home' || target === '/home') {
          appendTerminal(projects.map((item) => `${item.projectName}/`).join('  ') || '(empty)')
          return
        }
        const folder = target ? resolveCdTarget(target) : terminalCwd
        if (folder === null) {
          appendTerminal(projects.map((item) => `${item.projectName}/`).join('  ') || '(empty)')
          return
        }
        const prefix = folder ? `${folder}/` : ''
        const children = Object.values(project.files)
          .filter((file) => file.path.startsWith(prefix) && file.path !== folder)
          .map((file) => file.path.slice(prefix.length).split('/')[0])
        appendTerminal([...new Set(children)].sort().join('  ') || '(empty)')
      } else if (command === 'cd' || command === 'home') {
        const destination = command === 'home' ? '~' : args.join(' ')
        if (!destination || destination === '~' || destination === '/' || destination === '/home' || destination === 'home') {
          setTerminalAtHome(true)
          setTerminalCwd('')
          return
        }
        if (terminalAtHome) {
          const targetProject = projects.find(
            (item) => item.projectName === destination || item.projectId === destination,
          )
          if (!targetProject) {
            appendTerminal('Project not found. ls でプロジェクト一覧を確認してください。', 'error')
            return
          }
          activateProject(targetProject)
          appendTerminal(`Entered ${targetProject.projectName}.`)
          return
        }
        const folder = resolveCdTarget(destination)
        if (folder === null) {
          setTerminalAtHome(true)
          setTerminalCwd('')
          return
        }
        if (folder && project.files[folder]?.type !== 'directory') {
          appendTerminal('Directory not found.', 'error')
        } else {
          setTerminalCwd(folder)
        }
      } else if (command === 'cat') {
        if (!ensureProjectDirectory()) return
        const path = resolve(args[0])
        const file = project.files[path]
        appendTerminal(file?.type === 'file' ? file.content : 'File not found.', file ? 'output' : 'error')
      } else if (command === 'touch') {
        if (!ensureProjectDirectory()) return
        const path = resolve(args[0])
        if (!path) appendTerminal('touch requires a path.', 'error')
        else if (project.files[path]) appendTerminal('Path already exists.', 'error')
        else {
          updateCurrentProject((item) => ({
            ...item,
            files: { ...item.files, [path]: createFile(path, 'file') },
          }))
          appendTerminal(`Created ${path}`)
        }
      } else if (command === 'mkdir') {
        if (!ensureProjectDirectory()) return
        const path = resolve(args[0])
        if (!path) appendTerminal('mkdir requires a path.', 'error')
        else {
          updateCurrentProject((item) => ({
            ...item,
            files: { ...item.files, [path]: createFile(path, 'directory') },
          }))
          appendTerminal(`Created ${path}/`)
        }
      } else if (command === 'rm') {
        if (!ensureProjectDirectory()) return
        const path = resolve(args[0])
        if (!project.files[path]) appendTerminal('Path not found.', 'error')
        else {
          deletePath(path)
          appendTerminal(`Moved ${path} to trash.`)
        }
      } else if (command === 'rename') {
        if (!ensureProjectDirectory()) return
        const source = resolve(args[0])
        const destination = resolve(args[1])
        movePathInternal(source, destination, 'rename')
        appendTerminal(`Renamed ${source} to ${destination}.`)
      } else if (command === 'open') {
        if (!ensureProjectDirectory()) return
        const path = resolve(args[0] || project.entryFile)
        openFile(path)
        appendTerminal(`Opened ${path}.`)
      } else if (command === 'preview') {
        if (!ensureProjectDirectory()) return
        previewCurrentProject()
        appendTerminal('Preview opened in MineWeb Browser.')
      } else if (command === 'new-project') {
        const template = parseProjectTemplate(args)
        const name = parseProjectName(args, template)
        createTerminalProject(name, template)
      } else if (command === 'create-react' || command === 'new-react') {
        const name = args[0] || `react-project-${projects.length + 1}`
        createTerminalProject(name, 'react')
      } else if (command === 'list-projects') {
        appendTerminal(projects.map((item) => item.projectName).join('\n'))
      } else {
        appendTerminal(`Unknown command: ${command}`, 'error')
      }
    } catch (error) {
      appendTerminal(error instanceof Error ? error.message : 'Command failed.', 'error')
    }
  }

  const renderApp = (appId: AppId) => {
    if (!currentProject) {
      return <EmptyState title="プロジェクトがありません" detail="新しいプロジェクトを作成してください。" />
    }
    if (appId === 'code') {
      return (
        <CodeEditorApp
          activeFilePath={activeFilePath}
          createPath={createPathFromPrompt}
          deletePath={deletePath}
          duplicatePath={duplicatePath}
          movePath={movePath}
          openFile={openFile}
          openFileTabs={openFileTabs}
          preview={previewCurrentProject}
          project={currentProject}
          renamePath={renamePath}
          saveFile={saveFile}
          setActiveFilePath={setActiveFilePath}
          setOpenFileTabs={setOpenFileTabs}
          settings={settings.editor}
          updateFileContent={updateFileContent}
        />
      )
    }
    if (appId === 'browser') {
      return (
        <BrowserApp
          activeTab={activeBrowserTab}
          activeTabId={activeBrowserTabId}
          closeTab={closeBrowserTab}
          createProject={() => createProjectFromPrompt()}
          createReactProject={createReactProjectFromPrompt}
          createTab={createBrowserTab}
          navigate={navigateBrowser}
          project={currentProject}
          projects={projects}
          reload={() => activeBrowserTab && navigateBrowser(activeBrowserTab.id, activeBrowserTab.url, false)}
          settings={settings.browser}
          setActiveTabId={setActiveBrowserTabId}
          stepHistory={stepBrowserHistory}
          tabs={browserTabs}
        />
      )
    }
    if (appId === 'files') {
      return (
        <FileManagerApp
          copyPath={copyPath}
          createPath={createPathFromPrompt}
          createProject={() => createProjectFromPrompt()}
          currentProjectId={currentProject.projectId}
          deletePath={deletePath}
          deleteProject={deleteProject}
          duplicatePath={duplicatePath}
          duplicateProject={duplicateProject}
          movePath={movePath}
          openFile={openFile}
          projects={projects}
          renameProject={renameProject}
          renamePath={renamePath}
          restoreTrash={restoreTrash}
          selectProject={selectProject}
          trash={trash}
        />
      )
    }
    if (appId === 'terminal') {
      return (
        <TerminalApp
          lines={terminalLines}
          prompt={terminalPrompt}
          runCommand={runTerminalCommand}
        />
      )
    }
    return (
      <SettingsApp
        computerId={computerId}
        project={currentProject}
        settings={settings}
        setSettings={setSettings}
        showToast={showToast}
      />
    )
  }

  return (
    <main className="mineweb-os">
      <div className="desktop-grid" aria-hidden="true" />
      <section className="desktop-icons" aria-label="アプリランチャー">
        {desktopApps.map((appId) => (
          <button
            className="desktop-icon"
            key={appId}
            onDoubleClick={() => openApp(appId)}
            onClick={() => openApp(appId)}
            type="button"
          >
            <span>{APP_ICONS[appId]}</span>
            {APP_TITLES[appId].replace('MineWeb ', '')}
          </button>
        ))}
      </section>

      {currentProject && (
        <ProjectSwitcher
          createProject={() => createProjectFromPrompt()}
          currentProjectId={currentProject.projectId}
          duplicateProject={duplicateProject}
          openFiles={() => openApp('files')}
          projects={projects}
          renameProject={renameProject}
          selectProject={selectProject}
        />
      )}

      <section className="window-layer" aria-label="MineWeb workspace">
        {windows.map((windowItem) => (
          <WindowFrame
            active={activeWindowId === windowItem.id}
            close={() => closeWindow(windowItem.id)}
            focus={() => focusWindow(windowItem.id)}
            key={windowItem.id}
            minimize={() => minimizeWindow(windowItem.id)}
            moveWindow={moveWindow}
            toggleMaximize={() => toggleMaximizeWindow(windowItem.id)}
            windowItem={windowItem}
          >
            {renderApp(windowItem.appId)}
          </WindowFrame>
        ))}
      </section>

      <Taskbar
        activeWindowId={activeWindowId}
        clockProject={currentProject?.projectName ?? 'MineWeb'}
        openApp={openApp}
        openWindows={windows}
        restoreWindow={focusWindow}
      />

      <div className="toast-region" aria-live="polite">
        {toasts.map((toast) => (
          <div className={`toast toast-${toast.kind}`} key={toast.id}>
            {toast.message}
          </div>
        ))}
      </div>
    </main>
  )
}

function ProjectSwitcher({
  createProject,
  currentProjectId,
  duplicateProject,
  openFiles,
  projects,
  renameProject,
  selectProject,
}: {
  createProject: () => void
  currentProjectId: string
  duplicateProject: (projectId: string) => void
  openFiles: () => void
  projects: Project[]
  renameProject: (projectId: string) => void
  selectProject: (projectId: string) => void
}) {
  const currentProject = projects.find((project) => project.projectId === currentProjectId) ?? projects[0]

  return (
    <section className="project-switcher" aria-label="Project switcher">
      <span>Project</span>
      <select
        aria-label="Project"
        onChange={(event) => selectProject(event.target.value)}
        value={currentProject?.projectId ?? ''}
      >
        {projects.map((project) => (
          <option key={project.projectId} value={project.projectId}>
            {project.projectName}
          </option>
        ))}
      </select>
      <button onClick={createProject} title="New project" type="button">+</button>
      <button
        disabled={!currentProject}
        onClick={() => currentProject && renameProject(currentProject.projectId)}
        title="Rename project"
        type="button"
      >
        R
      </button>
      <button
        disabled={!currentProject}
        onClick={() => currentProject && duplicateProject(currentProject.projectId)}
        title="Duplicate project"
        type="button"
      >
        D
      </button>
      <button onClick={openFiles} title="Open Files" type="button">Files</button>
    </section>
  )
}

function WindowFrame({
  active,
  children,
  close,
  focus,
  minimize,
  moveWindow,
  toggleMaximize,
  windowItem,
}: {
  active: boolean
  children: ReactNode
  close: () => void
  focus: () => void
  minimize: () => void
  moveWindow: (id: string, x: number, y: number) => void
  toggleMaximize: () => void
  windowItem: OpenWindow
}) {
  const dragRef = useRef<DragState | null>(null)

  if (windowItem.minimized) return null

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      id: windowItem.id,
      offsetX: event.clientX - windowItem.x,
      offsetY: event.clientY - windowItem.y,
    }
    focus()
  }

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    moveWindow(dragRef.current.id, event.clientX - dragRef.current.offsetX, event.clientY - dragRef.current.offsetY)
  }

  const stopDrag = () => {
    dragRef.current = null
  }

  return (
    <article
      className={`app-window ${active ? 'is-active' : ''}`}
      onMouseDown={focus}
      style={{
        left: windowItem.x,
        top: windowItem.y,
        width: windowItem.width,
        height: windowItem.height,
        zIndex: windowItem.zIndex,
      }}
    >
      <div
        className="window-titlebar"
        onDoubleClick={toggleMaximize}
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={stopDrag}
      >
        <div className="window-title">
          <span>{APP_ICONS[windowItem.appId]}</span>
          {windowItem.title}
        </div>
        <div className="window-controls">
          <button aria-label="Minimize" onClick={minimize} title="Minimize" type="button">
            −
          </button>
          <button
            aria-label={windowItem.restoreBounds ? 'Restore' : 'Maximize'}
            onClick={toggleMaximize}
            title={windowItem.restoreBounds ? 'Restore' : 'Maximize'}
            type="button"
          >
            □
          </button>
          <button aria-label="Close" onClick={close} title="Close" type="button">
            ×
          </button>
        </div>
      </div>
      <div className="window-body">{children}</div>
    </article>
  )
}

function Taskbar({
  activeWindowId,
  clockProject,
  openApp,
  openWindows,
  restoreWindow,
}: {
  activeWindowId: string | null
  clockProject: string
  openApp: (appId: AppId) => void
  openWindows: OpenWindow[]
  restoreWindow: (id: string) => void
}) {
  const [clock, setClock] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <nav className="taskbar" aria-label="タスクバー">
      <button className="start-button" onClick={() => openApp('files')} type="button">
        Start
      </button>
      <div className="taskbar-apps">
        {openWindows.map((windowItem) => (
          <button
            className={activeWindowId === windowItem.id ? 'is-active' : ''}
            key={windowItem.id}
            onClick={() => restoreWindow(windowItem.id)}
            type="button"
          >
            <span>{APP_ICONS[windowItem.appId]}</span>
            {windowItem.title.replace('MineWeb ', '')}
          </button>
        ))}
      </div>
      <div className="taskbar-status">
        <span>{clockProject}</span>
        <time>{clock.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}</time>
      </div>
    </nav>
  )
}

function CodeEditorApp({
  activeFilePath,
  createPath,
  deletePath,
  duplicatePath,
  movePath,
  openFile,
  openFileTabs,
  preview,
  project,
  renamePath,
  saveFile,
  setActiveFilePath,
  setOpenFileTabs,
  settings,
  updateFileContent,
}: {
  activeFilePath: string
  createPath: (type: FileKind) => void
  deletePath: (path: string) => void
  duplicatePath: (path: string) => void
  movePath: (path: string) => void
  openFile: (path: string) => void
  openFileTabs: string[]
  preview: () => void
  project: Project
  renamePath: (path: string) => void
  saveFile: (path: string) => void
  setActiveFilePath: Dispatch<SetStateAction<string>>
  setOpenFileTabs: Dispatch<SetStateAction<string[]>>
  settings: EditorSettings
  updateFileContent: (path: string, content: string) => void
}) {
  const activeFile = project.files[activeFilePath]?.type === 'file' ? project.files[activeFilePath] : undefined
  const [saveState, setSaveState] = useState('保存済み')
  const autosaveTimer = useRef<number | null>(null)
  const clipboardCommandsRef = useRef<EditorClipboardCommands>({
    copy: async () => {},
    paste: async () => {},
  })

  const onChange = (content: string) => {
    if (!activeFile) return
    updateFileContent(activeFile.path, content)
    if (!settings.autoSave) {
      setSaveState('未保存')
      return
    }
    setSaveState('保存待ち')
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current)
    autosaveTimer.current = window.setTimeout(() => {
      saveFile(activeFile.path)
      setSaveState('自動保存済み')
    }, 1000)
  }

  const closeTab = (path: string) => {
    const closingIndex = openFileTabs.findIndex((tab) => tab === path)
    const nextTabs = openFileTabs.filter((tab) => tab !== path)
    setOpenFileTabs(nextTabs)
    if (activeFilePath === path || !nextTabs.includes(activeFilePath)) {
      setActiveFilePath(nextTabs[Math.min(Math.max(closingIndex, 0), nextTabs.length - 1)] ?? '')
    }
  }

  const runClipboardCommand = async (
    action: keyof EditorClipboardCommands,
    successMessage: string,
  ) => {
    try {
      await clipboardCommandsRef.current[action]()
      setSaveState(successMessage)
    } catch {
      setSaveState('Clipboard unavailable')
    }
  }

  return (
    <div className="code-app">
      <aside className="explorer-pane">
        <div className="pane-header">
          <span>{project.projectName}</span>
          <div className="mini-actions">
            <button onClick={() => createPath('file')} title="New file" type="button">+</button>
            <button onClick={() => createPath('directory')} title="New folder" type="button">▱</button>
          </div>
        </div>
        <FileTree
          activePath={activeFile?.path ?? ''}
          deletePath={deletePath}
          duplicatePath={duplicatePath}
          files={project.files}
          movePath={movePath}
          openFile={openFile}
          renamePath={renamePath}
        />
      </aside>
      <section className="editor-pane">
        <div className="editor-toolbar">
          <div className="editor-tabs">
            {openFileTabs.map((path) => (
              <div
                className={path === activeFile?.path ? 'is-active' : ''}
                key={path}
              >
                <button
                  className="editor-tab-select"
                  onClick={() => setActiveFilePath(path)}
                  title={path}
                  type="button"
                >
                  {nameFor(path)}
                </button>
                <button
                  aria-label={`Close ${nameFor(path)}`}
                  className="editor-tab-close"
                  onMouseDown={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    if (event.button === 0) closeTab(path)
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    closeTab(path)
                  }}
                  title="Close tab"
                  type="button"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="toolbar-actions">
            <button
              disabled={!activeFile}
              onClick={() => activeFile && closeTab(activeFile.path)}
              title="Close active tab"
              type="button"
            >
              ×
            </button>
            <button
              disabled={!activeFile}
              onClick={() => void runClipboardCommand('copy', 'Copied')}
              type="button"
            >
              Copy
            </button>
            <button
              disabled={!activeFile}
              onClick={() => void runClipboardCommand('paste', 'Pasted')}
              type="button"
            >
              Paste
            </button>
            <button onClick={() => activeFile && saveFile(activeFile.path)} type="button">Save</button>
            <button onClick={preview} type="button">Preview</button>
          </div>
        </div>
        {activeFile ? (
          <MonacoEditorPane
            clipboardCommandsRef={clipboardCommandsRef}
            content={activeFile.content}
            path={activeFile.path}
            save={() => saveFile(activeFile.path)}
            settings={settings}
            updateContent={onChange}
          />
        ) : (
          <EmptyState title="ファイルを選択" detail="Explorer から編集するファイルを開いてください。" />
        )}
        <footer className="editor-status">
          <span>{activeFile?.path ?? 'No file'}</span>
          <span>{activeFile ? languageFor(activeFile.path) : 'plaintext'}</span>
          <span>Tab {settings.tabSize}</span>
          <span>{saveState}</span>
        </footer>
      </section>
    </div>
  )
}

function MonacoEditorPane({
  clipboardCommandsRef,
  content,
  path,
  save,
  settings,
  updateContent,
}: {
  clipboardCommandsRef: MutableRefObject<EditorClipboardCommands>
  content: string
  path: string
  save: () => void
  settings: EditorSettings
  updateContent: (content: string) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const onChangeRef = useRef(updateContent)
  const saveRef = useRef(save)
  const initialSettingsRef = useRef(settings)

  useEffect(() => {
    clipboardCommandsRef.current = {
      copy: async () => {
        const editor = editorRef.current
        if (!editor) {
          throw new Error('Clipboard unavailable.')
        }
        await copyFromEditor(editor)
      },
      paste: async () => {
        const editor = editorRef.current
        if (!editor) {
          throw new Error('Clipboard unavailable.')
        }
        await pasteIntoEditorFromClipboard(editor)
      },
    }
    return () => {
      clipboardCommandsRef.current = {
        copy: async () => {},
        paste: async () => {},
      }
    }
  }, [clipboardCommandsRef])

  useEffect(() => {
    onChangeRef.current = updateContent
    saveRef.current = save
  }, [save, updateContent])

  useEffect(() => {
    if (!containerRef.current) return
    monaco.editor.defineTheme('mineweb-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'tag', foreground: '7dd3fc' },
        { token: 'attribute.name', foreground: 'facc15' },
        { token: 'string', foreground: '86efac' },
      ],
      colors: {
        'editor.background': '#10131a',
        'editor.lineHighlightBackground': '#1c2430',
      },
    })
    const editor = monaco.editor.create(containerRef.current, {
      automaticLayout: true,
      fontFamily: 'JetBrains Mono, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: initialSettingsRef.current.fontSize,
      insertSpaces: true,
      minimap: { enabled: initialSettingsRef.current.minimap },
      tabSize: initialSettingsRef.current.tabSize,
      theme: initialSettingsRef.current.theme === 'dark' ? 'mineweb-dark' : 'vs',
      wordWrap: initialSettingsRef.current.wordWrap ? 'on' : 'off',
    })
    editorRef.current = editor
    const changeSubscription = editor.onDidChangeModelContent(() => {
      onChangeRef.current(editor.getValue())
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current())
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyC, () => {
      void copyFromEditor(editor)
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyV, () => {
      void pasteIntoEditorFromClipboard(editor)
    })
    editor.addCommand(monaco.KeyCode.Tab, () => {
      if (!expandEmmet(editor)) {
        const tabSize = editor.getModel()?.getOptions().tabSize ?? initialSettingsRef.current.tabSize
        editor.trigger('keyboard', 'type', { text: ' '.repeat(Math.max(1, tabSize)) })
      }
    })
    const editorNode = editor.getDomNode()
    const handleCopy = (event: ClipboardEvent) => {
      if (!editor.hasTextFocus()) return
      const text = editorClipboardText(editor)
      if (event.clipboardData) {
        event.clipboardData.setData('text/plain', text)
        event.preventDefault()
        return
      }
      void copyFromEditor(editor)
    }
    const handlePaste = (event: ClipboardEvent) => {
      if (!editor.hasTextFocus()) return
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (!text) return
      event.preventDefault()
      typeIntoEditor(editor, text)
      editor.focus()
    }
    editorNode?.addEventListener('copy', handleCopy, true)
    editorNode?.addEventListener('paste', handlePaste, true)
    return () => {
      editorNode?.removeEventListener('copy', handleCopy, true)
      editorNode?.removeEventListener('paste', handlePaste, true)
      changeSubscription.dispose()
      editor.dispose()
    }
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.updateOptions({
      fontSize: settings.fontSize,
      minimap: { enabled: settings.minimap },
      theme: settings.theme === 'dark' ? 'mineweb-dark' : 'vs',
      wordWrap: settings.wordWrap ? 'on' : 'off',
    })
    applyModelIndentation(editor.getModel(), settings.tabSize)
    monaco.editor.setTheme(settings.theme === 'dark' ? 'mineweb-dark' : 'vs')
  }, [settings.fontSize, settings.minimap, settings.tabSize, settings.theme, settings.wordWrap])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const uri = monaco.Uri.parse(`mineweb:///${path}`)
    const language = languageFor(path)
    let model = monaco.editor.getModel(uri)
    if (!model) {
      model = monaco.editor.createModel(content, language, uri)
    } else {
      monaco.editor.setModelLanguage(model, language)
      if (model.getValue() !== content) model.setValue(content)
    }
    applyModelIndentation(model, settings.tabSize)
    editor.setModel(model)
  }, [content, path, settings.tabSize])

  return <div className="monaco-host" ref={containerRef} />
}

function applyModelIndentation(model: monaco.editor.ITextModel | null, tabSize: number) {
  model?.updateOptions({
    indentSize: tabSize,
    insertSpaces: true,
    tabSize,
  })
}

function expandEmmet(editor: monaco.editor.IStandaloneCodeEditor) {
  const model = editor.getModel()
  const position = editor.getPosition()
  if (!model || !position) return false
  const line = model.getLineContent(position.lineNumber)
  const beforeCursor = line.slice(0, position.column - 1)
  const match = beforeCursor.match(/(!|link:css|script:src|div|button)$/)
  if (!match) return false
  const abbreviation = match[1]
  const snippets: Record<string, string> = {
    '!': `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>|</title>
</head>
<body>
  
</body>
</html>`,
    div: '<div>|</div>',
    button: '<button>|</button>',
    'link:css': '<link rel="stylesheet" href="style.css">',
    'script:src': '<script src="script.js"></script>',
  }
  const rawSnippet = snippets[abbreviation]
  const cursorIndex = rawSnippet.indexOf('|')
  const snippet = rawSnippet.replace('|', '')
  const startColumn = position.column - abbreviation.length
  editor.executeEdits('mineweb-emmet', [
    {
      range: new monaco.Range(position.lineNumber, startColumn, position.lineNumber, position.column),
      text: snippet,
    },
  ])
  if (cursorIndex >= 0) {
    const prefix = snippet.slice(0, cursorIndex)
    const lineOffset = prefix.split('\n').length - 1
    const columnOffset = lineOffset === 0 ? startColumn + prefix.length : prefix.split('\n').at(-1)!.length + 1
    editor.setPosition({
      lineNumber: position.lineNumber + lineOffset,
      column: columnOffset,
    })
  }
  return true
}

function FileTree({
  activePath,
  deletePath,
  duplicatePath,
  files,
  movePath,
  openFile,
  renamePath,
}: {
  activePath: string
  deletePath: (path: string) => void
  duplicatePath: (path: string) => void
  files: Record<string, MineWebFile>
  movePath: (path: string) => void
  openFile: (path: string) => void
  renamePath: (path: string) => void
}) {
  const nodes = useMemo(() => buildTree(files), [files])
  return (
    <div className="file-tree">
      {nodes.map((node) => (
        <TreeRow
          activePath={activePath}
          deletePath={deletePath}
          duplicatePath={duplicatePath}
          key={node.path}
          movePath={movePath}
          node={node}
          openFile={openFile}
          renamePath={renamePath}
        />
      ))}
    </div>
  )
}

function TreeRow({
  activePath,
  deletePath,
  duplicatePath,
  movePath,
  node,
  openFile,
  renamePath,
}: {
  activePath: string
  deletePath: (path: string) => void
  duplicatePath: (path: string) => void
  movePath: (path: string) => void
  node: TreeNode
  openFile: (path: string) => void
  renamePath: (path: string) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const isDirectory = node.type === 'directory'
  return (
    <div className="tree-row-wrap">
      <div className={`tree-row ${activePath === node.path ? 'is-active' : ''}`}>
        <button
          className="tree-label"
          onClick={() => (isDirectory ? setExpanded((value) => !value) : openFile(node.path))}
          type="button"
        >
          <span>{isDirectory ? (expanded ? '▾' : '▸') : '·'}</span>
          <span>{isDirectory ? '▱' : fileGlyph(node.path)}</span>
          {node.name}
        </button>
        <div className="tree-actions">
          <button onClick={() => renamePath(node.path)} title="Rename" type="button">R</button>
          <button onClick={() => duplicatePath(node.path)} title="Duplicate" type="button">D</button>
          <button onClick={() => movePath(node.path)} title="Move" type="button">M</button>
          <button onClick={() => deletePath(node.path)} title="Delete" type="button">×</button>
        </div>
      </div>
      {isDirectory && expanded && node.children.length > 0 && (
        <div className="tree-children">
          {node.children.map((child) => (
            <TreeRow
              activePath={activePath}
              deletePath={deletePath}
              duplicatePath={duplicatePath}
              key={child.path}
              movePath={movePath}
              node={child}
              openFile={openFile}
              renamePath={renamePath}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function fileGlyph(path: string) {
  const ext = extensionFor(path)
  if (ext === 'html') return '<>'
  if (ext === 'css') return '#'
  if (ext === 'js') return 'JS'
  if (ext === 'json') return '{}'
  if (ext === 'md') return 'MD'
  return '--'
}

function BrowserApp({
  activeTab,
  activeTabId,
  closeTab,
  createProject,
  createReactProject,
  createTab,
  navigate,
  project,
  projects,
  reload,
  settings,
  setActiveTabId,
  stepHistory,
  tabs,
}: {
  activeTab?: BrowserTab
  activeTabId: string
  closeTab: (tabId: string) => void
  createProject: () => void
  createReactProject: () => void
  createTab: () => void
  navigate: (tabId: string, url: string, pushHistory?: boolean) => void
  project: Project
  projects: Project[]
  reload: () => void
  settings: BrowserSettings
  setActiveTabId: Dispatch<SetStateAction<string>>
  stepHistory: (direction: -1 | 1) => void
  tabs: BrowserTab[]
}) {
  const urlInputRef = useRef<HTMLInputElement | null>(null)

  return (
    <div className="browser-app">
      <div className="browser-tabs">
        {projects.length > 0 && (
          <span className="browser-project-pill">{project.projectName}</span>
        )}
        <button onClick={() => createTab()} title="New tab" type="button">+</button>
        <button
          disabled={!activeTab}
          onClick={() => activeTab && closeTab(activeTab.id)}
          title="Close active tab"
          type="button"
        >
          ×
        </button>
        <BrowserTabStrip
          activeTabId={activeTabId}
          closeTab={closeTab}
          setActiveTabId={setActiveTabId}
          tabs={tabs}
        />
      </div>
      {activeTab ? (
        <>
          <form
            className="browser-toolbar"
            onSubmit={(event) => {
              event.preventDefault()
              navigate(activeTab.id, urlInputRef.current?.value ?? settings.defaultHome)
            }}
          >
            <button onClick={() => stepHistory(-1)} title="Back" type="button">←</button>
            <button onClick={() => stepHistory(1)} title="Forward" type="button">→</button>
            <button onClick={reload} title="Reload" type="button">⟳</button>
            <button onClick={() => navigate(activeTab.id, settings.defaultHome)} title="Home" type="button">⌂</button>
            <input
              aria-label="URL"
              defaultValue={activeTab.url}
              key={`${activeTab.id}-${activeTab.url}`}
              ref={urlInputRef}
              spellCheck={false}
            />
            <button title="Open" type="submit">Go</button>
          </form>
          <BrowserViewport
            createProject={createProject}
            createReactProject={createReactProject}
            openProject={(projectItem) => navigate(activeTab.id, `mineweb://project/${projectItem.projectId}/${projectItem.entryFile}`)}
            projects={projects}
            settings={settings}
            tab={activeTab}
          />
        </>
      ) : (
        <div className="browser-empty">
          <EmptyState title="タブがありません" detail="左上の + で新しいタブを開けます。" />
        </div>
      )}
    </div>
  )
}

function BrowserTabStrip({
  activeTabId,
  closeTab,
  setActiveTabId,
  tabs,
}: {
  activeTabId: string
  closeTab: (tabId: string) => void
  setActiveTabId: Dispatch<SetStateAction<string>>
  tabs: BrowserTab[]
}) {
  return (
    <div className="browser-tab-strip">
      {tabs.map((tab) => (
        <div
          className={tab.id === activeTabId ? 'is-active' : ''}
          key={tab.id}
        >
          <button
            className="browser-tab-select"
            onClick={() => setActiveTabId(tab.id)}
            type="button"
          >
            {tab.title}
          </button>
          <button
            aria-label={`Close ${tab.title}`}
            className="browser-tab-close"
            onMouseDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
              if (event.button === 0) closeTab(tab.id)
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              closeTab(tab.id)
            }}
            title="Close tab"
            type="button"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}

function BrowserViewport({
  createProject,
  createReactProject,
  openProject,
  projects,
  settings,
  tab,
}: {
  createProject: () => void
  createReactProject: () => void
  openProject: (project: Project) => void
  projects: Project[]
  settings: BrowserSettings
  tab: BrowserTab
}) {
  if (tab.url === 'mineweb://home') {
    return (
      <div className="browser-home">
        <h2>MineWeb Browser</h2>
        <div className="home-actions">
          <button onClick={createProject} type="button">New HTML Project</button>
          <button onClick={createReactProject} type="button">New React Project</button>
        </div>
        <div className="quick-links">
          {projects.map((project) => (
            <button key={project.projectId} onClick={() => openProject(project)} type="button">
              {project.projectName}
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (tab.url === 'mineweb://blocked') {
    return <EmptyState title="外部サイト閲覧は無効です" detail="Settings で外部サイト閲覧を許可できます。" />
  }

  if (isExternalUrl(tab.url)) {
    return (
      <iframe
        className="browser-frame"
        key={`${tab.id}-${tab.reloadKey}`}
        sandbox={settings.allowJavaScript ? 'allow-scripts allow-forms allow-popups' : 'allow-forms'}
        src={tab.url}
        title={tab.title}
      />
    )
  }

  const preview = resolveMineWebUrl(tab.url, projects, settings.allowJavaScript)
  if (!preview) {
    return <EmptyState title="URLを開けません" detail={tab.url} />
  }
  return (
    <iframe
      className="browser-frame"
      key={`${tab.id}-${tab.reloadKey}-${tab.url}`}
      sandbox={settings.allowJavaScript ? 'allow-scripts allow-forms allow-modals' : 'allow-forms'}
      srcDoc={preview}
      title={tab.title}
    />
  )
}

function resolveMineWebUrl(url: string, projects: Project[], allowJavaScript: boolean) {
  const match = url.match(/^mineweb:\/\/project\/([^/]+)\/(.+)$/)
  if (!match) return null
  const project = projects.find((item) => item.projectId === match[1])
  if (!project) return null
  const path = normalizePath(match[2])
  const file = project.files[path]
  if (!file || file.type !== 'file') return null
  if (languageFor(path) !== 'html') return `<pre>${escapeHtml(file.content)}</pre>`
  return buildPreviewDocument(file.content, project, allowJavaScript)
}

function buildPreviewDocument(html: string, project: Project, allowJavaScript: boolean) {
  let output = html.replace(
    /<link\s+([^>]*?)href=["']\.?\/?([^"']+)["']([^>]*)>/gi,
    (_full, before: string, href: string, after: string) => {
      const path = normalizePath(href)
      const file = project.files[path]
      if (!file || file.type !== 'file') return ''
      return `<style data-mineweb-href="${escapeHtml(`${before}${after}`)}">\n${file.content}\n</style>`
    },
  )
  output = output.replace(
    /<script\s+([^>]*?)src=["']\.?\/?([^"']+)["']([^>]*)><\/script>/gi,
    (_full, before: string, src: string, after: string) => {
      const path = normalizePath(src)
      const file = project.files[path]
      if (!file || file.type !== 'file') return ''
      if (!allowJavaScript) return '<!-- JavaScript disabled by MineWeb settings -->'
      return `<script data-mineweb-src="${escapeHtml(`${before}${after}`)}">\n${file.content}\n</script>`
    },
  )
  return output
}

function titleForUrl(url: string, project?: Project) {
  if (typeof url !== 'string') return 'New Tab'
  if (url === 'mineweb://home') return 'Home'
  if (url === 'mineweb://blocked') return 'Blocked'
  if (url.startsWith('mineweb://project/')) {
    const file = url.split('/').pop() ?? 'Preview'
    return `${project?.projectName ?? 'Project'} · ${file}`
  }
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

function FileManagerApp({
  copyPath,
  createPath,
  createProject,
  currentProjectId,
  deletePath,
  deleteProject,
  duplicatePath,
  duplicateProject,
  movePath,
  openFile,
  projects,
  renameProject,
  renamePath,
  restoreTrash,
  selectProject,
  trash,
}: {
  copyPath: (path: string) => void
  createPath: (type: FileKind) => void
  createProject: () => void
  currentProjectId: string
  deletePath: (path: string) => void
  deleteProject: (projectId: string) => void
  duplicatePath: (path: string) => void
  duplicateProject: (projectId: string) => void
  movePath: (path: string) => void
  openFile: (path: string) => void
  projects: Project[]
  renameProject: (projectId: string) => void
  renamePath: (path: string) => void
  restoreTrash: (entryId: string) => void
  selectProject: (projectId: string) => void
  trash: TrashEntry[]
}) {
  const project = projects.find((item) => item.projectId === currentProjectId) ?? projects[0]
  const files = Object.values(project.files).sort((a, b) => a.path.localeCompare(b.path))
  const projectTrash = trash.filter((entry) => entry.projectId === project.projectId)
  return (
    <div className="files-app">
      <aside className="files-sidebar">
        <div className="pane-header">
          <span>Projects</span>
          <button onClick={createProject} type="button">+</button>
        </div>
        {projects.map((item) => (
          <button
            className={item.projectId === project.projectId ? 'is-active' : ''}
            key={item.projectId}
            onClick={() => selectProject(item.projectId)}
            type="button"
          >
            {item.projectName}
          </button>
        ))}
      </aside>
      <section className="files-main">
        <div className="files-toolbar">
          <strong>{project.projectName}</strong>
          <button onClick={() => createPath('file')} type="button">New File</button>
          <button onClick={() => createPath('directory')} type="button">New Folder</button>
          <button onClick={() => renameProject(project.projectId)} type="button">Rename Project</button>
          <button onClick={() => duplicateProject(project.projectId)} type="button">Duplicate Project</button>
          <button onClick={() => deleteProject(project.projectId)} type="button">Delete Project</button>
        </div>
        <div className="file-table" role="table">
          <div className="file-table-head" role="row">
            <span>Name</span>
            <span>Type</span>
            <span>Size</span>
            <span>Updated</span>
            <span>Actions</span>
          </div>
          {files.map((file) => (
            <div className="file-table-row" key={file.path} role="row">
              <button onClick={() => (file.type === 'file' ? openFile(file.path) : undefined)} type="button">
                {file.type === 'directory' ? '▱' : fileGlyph(file.path)} {file.path}
              </button>
              <span>{file.type}</span>
              <span>{file.type === 'file' ? `${Math.ceil(file.size / 1024)} KB` : '-'}</span>
              <span>{readableDate(file.updatedAt)}</span>
              <span className="row-actions">
                <button onClick={() => renamePath(file.path)} type="button">Rename</button>
                <button onClick={() => copyPath(file.path)} type="button">Copy</button>
                <button onClick={() => movePath(file.path)} type="button">Move</button>
                <button onClick={() => duplicatePath(file.path)} type="button">Duplicate</button>
                <button onClick={() => deletePath(file.path)} type="button">Delete</button>
              </span>
            </div>
          ))}
        </div>
        <section className="trash-panel">
          <h3>Trash</h3>
          {projectTrash.length === 0 ? (
            <p>ゴミ箱は空です。</p>
          ) : (
            projectTrash.map((entry) => (
              <div className="trash-row" key={entry.id}>
                <span>{entry.originalPath}</span>
                <span>{readableDate(entry.deletedAt)}</span>
                <button onClick={() => restoreTrash(entry.id)} type="button">Restore</button>
              </div>
            ))
          )}
        </section>
      </section>
    </div>
  )
}

function TerminalApp({
  lines,
  prompt,
  runCommand,
}: {
  lines: TerminalLine[]
  prompt: string
  runCommand: (command: string) => Promise<void>
}) {
  const [input, setInput] = useState('')
  const [isRunning, setIsRunning] = useState(false)
  const endRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const execute = async () => {
    if (!input.trim() || isRunning) return
    const command = input
    setInput('')
    setIsRunning(true)
    try {
      await runCommand(command)
    } finally {
      setIsRunning(false)
    }
  }

  const copyOutput = async () => {
    try {
      const start = inputRef.current?.selectionStart ?? 0
      const end = inputRef.current?.selectionEnd ?? 0
      const selectedInput = start !== end ? input.slice(start, end) : ''
      await writeClipboardText(selectedInput || lines.map((line) => line.text).join('\n'))
    } catch {
      // Clipboard access can be denied by embedded browser permissions.
    }
  }

  const insertInputText = (text: string) => {
    if (!text) return
    const inputElement = inputRef.current
    const start = inputElement?.selectionStart ?? input.length
    const end = inputElement?.selectionEnd ?? input.length
    setInput((value) => {
      const safeStart = Math.min(start, value.length)
      const safeEnd = Math.min(end, value.length)
      const next = `${value.slice(0, safeStart)}${text}${value.slice(safeEnd)}`
      const cursor = safeStart + text.length
      window.requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputRef.current?.setSelectionRange(cursor, cursor)
      })
      return next
    })
  }

  const pasteInput = async () => {
    try {
      insertInputText(await readClipboardText())
    } catch {
      // Clipboard access can be denied by embedded browser permissions.
    }
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [lines])

  return (
    <form
      className="terminal-app"
      onSubmit={(event) => {
        event.preventDefault()
        execute()
      }}
    >
      <div className="terminal-output">
        {lines.map((line) => (
          <pre className={`terminal-line terminal-${line.tone}`} key={line.id}>
            {line.text}
          </pre>
        ))}
        <div ref={endRef} />
      </div>
      <div className="terminal-input">
        <span className="terminal-prompt">{prompt}</span>
        <input
          autoCapitalize="off"
          autoComplete="off"
          onKeyDown={(event) => {
            const shortcut = event.metaKey || event.ctrlKey
            const key = event.key.toLowerCase()
            if (shortcut && key === 'c') {
              event.preventDefault()
              void copyOutput()
              return
            }
            if (shortcut && key === 'v') {
              event.preventDefault()
              void pasteInput()
              return
            }
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              execute()
            }
          }}
          onChange={(event) => setInput(event.target.value)}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text/plain')
            if (!text) return
            event.preventDefault()
            insertInputText(text)
          }}
          ref={inputRef}
          spellCheck={false}
          value={input}
        />
        <button onClick={() => void copyOutput()} type="button">Copy</button>
        <button onClick={() => void pasteInput()} type="button">Paste</button>
        <button disabled={isRunning} type="submit">{isRunning ? 'Running' : 'Run'}</button>
      </div>
    </form>
  )
}

function SettingsApp({
  computerId,
  project,
  settings,
  setSettings,
  showToast,
}: {
  computerId: string
  project: Project
  settings: ComputerSettings
  setSettings: Dispatch<SetStateAction<ComputerSettings>>
  showToast: (message: string, kind?: ToastKind) => void
}) {
  const updateSettings = (patch: Partial<ComputerSettings>) => {
    setSettings((current) => ({ ...current, ...patch }))
  }
  const updateEditor = (patch: Partial<EditorSettings>) => {
    setSettings((current) => ({ ...current, editor: { ...current.editor, ...patch } }))
  }
  const updateBrowser = (patch: Partial<BrowserSettings>) => {
    setSettings((current) => ({ ...current, browser: { ...current.browser, ...patch } }))
  }

  return (
    <div className="settings-app">
      <section>
        <h3>Computer</h3>
        <dl className="settings-list">
          <div>
            <dt>Computer ID</dt>
            <dd>{computerId}</dd>
          </div>
          <div>
            <dt>Default Project</dt>
            <dd>{project.projectName}</dd>
          </div>
          <div>
            <dt>Permission</dt>
            <dd>
              <select
                onChange={(event) => updateSettings({ permissionMode: event.target.value as PermissionMode })}
                value={settings.permissionMode}
              >
                <option value="OWNER_ONLY">OWNER_ONLY</option>
                <option value="TRUSTED_PLAYERS">TRUSTED_PLAYERS</option>
                <option value="PUBLIC_VIEW_ONLY">PUBLIC_VIEW_ONLY</option>
                <option value="PUBLIC_EDIT" disabled={!settings.allowPublicEdit}>PUBLIC_EDIT</option>
              </select>
            </dd>
          </div>
          <div>
            <dt>Trusted Players</dt>
            <dd>
              <input
                onChange={(event) => updateSettings({ trustedPlayers: event.target.value })}
                value={settings.trustedPlayers}
              />
            </dd>
          </div>
        </dl>
      </section>

      <section>
        <h3>Appearance</h3>
        <div className="segmented">
          {(['dark', 'light', 'minecraft', 'blue', 'retro'] as ThemeName[]).map((theme) => (
            <button
              className={settings.theme === theme ? 'is-active' : ''}
              key={theme}
              onClick={() => updateSettings({ theme })}
              type="button"
            >
              {theme}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-grid">
        <label>
          Font Size
          <input
            max={24}
            min={10}
            onChange={(event) => updateEditor({ fontSize: Number(event.target.value) })}
            type="range"
            value={settings.editor.fontSize}
          />
          <span>{settings.editor.fontSize}px</span>
        </label>
        <label>
          Tab Size
          <input
            max={8}
            min={2}
            onChange={(event) => updateEditor({ tabSize: Number(event.target.value) })}
            type="range"
            value={settings.editor.tabSize}
          />
          <span>{settings.editor.tabSize}</span>
        </label>
        <Toggle checked={settings.editor.wordWrap} label="Word Wrap" onChange={(wordWrap) => updateEditor({ wordWrap })} />
        <Toggle checked={settings.editor.minimap} label="Minimap" onChange={(minimap) => updateEditor({ minimap })} />
        <Toggle checked={settings.editor.autoSave} label="Auto Save" onChange={(autoSave) => updateEditor({ autoSave })} />
        <Toggle checked={settings.browser.allowExternalWebsites} label="External Websites" onChange={(allowExternalWebsites) => updateBrowser({ allowExternalWebsites })} />
        <Toggle checked={settings.browser.allowJavaScript} label="JavaScript" onChange={(allowJavaScript) => updateBrowser({ allowJavaScript })} />
        <Toggle checked={settings.browser.allowPopups} label="Popups" onChange={(allowPopups) => updateBrowser({ allowPopups })} />
        <Toggle checked={settings.browser.allowDownloads} label="Downloads" onChange={(allowDownloads) => updateBrowser({ allowDownloads })} />
        <Toggle checked={settings.allowAdvancedTerminal} label="Advanced Terminal" onChange={(allowAdvancedTerminal) => updateSettings({ allowAdvancedTerminal })} />
        <Toggle checked={settings.deleteDataOnBreak} label="Delete Data On Break" onChange={(deleteDataOnBreak) => updateSettings({ deleteDataOnBreak })} />
        <Toggle checked={settings.syncProjectsToServer} label="Server Sync" onChange={(syncProjectsToServer) => updateSettings({ syncProjectsToServer })} />
        <Toggle checked={settings.allowPublicEdit} label="Allow Public Edit" onChange={(allowPublicEdit) => updateSettings({ allowPublicEdit })} />
        <label>
          Max Browser Tabs
          <input
            max={10}
            min={1}
            onChange={(event) => updateBrowser({ maxTabs: Number(event.target.value) })}
            type="range"
            value={settings.browser.maxTabs}
          />
          <span>{settings.browser.maxTabs}</span>
        </label>
        <label>
          Max File Size
          <input
            max={5}
            min={1}
            onChange={(event) => updateSettings({ maxFileSizeMb: Number(event.target.value) })}
            type="range"
            value={settings.maxFileSizeMb}
          />
          <span>{settings.maxFileSizeMb} MB</span>
        </label>
        <label>
          Max Project Size
          <input
            max={100}
            min={20}
            onChange={(event) => updateSettings({ maxProjectSizeMb: Number(event.target.value) })}
            type="range"
            value={settings.maxProjectSizeMb}
          />
          <span>{settings.maxProjectSizeMb} MB</span>
        </label>
      </section>

      <div className="settings-actions">
        <button
          onClick={() => {
            setSettings(DEFAULT_SETTINGS)
            showToast('設定を初期値に戻しました。', 'success')
          }}
          type="button"
        >
          Reset Settings
        </button>
      </div>
    </div>
  )
}

function Toggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean
  label: string
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="toggle-row">
      <span>{label}</span>
      <input
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
    </label>
  )
}

function EmptyState({ detail, title }: { detail: string; title: string }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
  )
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export default App
