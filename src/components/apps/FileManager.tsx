import { useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  File,
  FileText,
  Folder,
  FolderOpen,
  Home,
  Monitor,
} from 'lucide-react';
import {
  fileSize,
  fileTypeLabel,
  getNode,
  humanSize,
  listDir,
  prettyPath,
} from '../../vm/filesystem';
import { LOCAL_HOME } from '../../vm/lab';
import type { FsNode } from '../../vm/types';

interface FileManagerProps {
  fs: FsNode;
  onOpenFile: (path: string) => void;
  onTitle: (title: string) => void;
}

const SHORTCUTS = [
  { label: 'Home', path: '/home/kali', icon: Home },
  { label: 'Desktop', path: '/home/kali/Desktop', icon: Monitor },
  { label: 'Documents', path: '/home/kali/Documents', icon: FileText },
  { label: 'Downloads', path: '/home/kali/Downloads', icon: Download },
  { label: 'Wordlists', path: '/usr/share/wordlists', icon: FolderOpen },
  { label: 'Lab files', path: '/opt/lab', icon: Folder },
];

const MODIFIED = 'Today 09:41';

function joinPath(base: string, name: string): string {
  return base === '/' ? `/${name}` : `${base}/${name}`;
}

function crumbs(path: string): Array<{ label: string; path: string }> {
  const parts = path.split('/').filter(Boolean);
  const out: Array<{ label: string; path: string }> = [{ label: '/', path: '/' }];
  let acc = '';
  for (const part of parts) {
    acc += `/${part}`;
    out.push({ label: part, path: acc });
  }
  return out;
}

export function FileManager({ fs, onOpenFile, onTitle }: FileManagerProps) {
  const [path, setPath] = useState('/home/kali');
  const [history, setHistory] = useState<string[]>(['/home/kali']);
  const [histIndex, setHistIndex] = useState(0);
  const [showHidden, setShowHidden] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [coarse] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
  );

  useEffect(() => {
    onTitle(`Files — ${prettyPath(path, LOCAL_HOME)}`);
  }, [path, onTitle]);

  const navigate = (next: string) => {
    if (next === path) return;
    const trimmed = history.slice(0, histIndex + 1).concat(next);
    setHistory(trimmed);
    setHistIndex(trimmed.length - 1);
    setPath(next);
    setSelected(null);
  };

  const goBack = () => {
    if (histIndex <= 0) return;
    const next = histIndex - 1;
    setHistIndex(next);
    setPath(history[next]);
    setSelected(null);
  };

  const goForward = () => {
    if (histIndex >= history.length - 1) return;
    const next = histIndex + 1;
    setHistIndex(next);
    setPath(history[next]);
    setSelected(null);
  };

  const goUp = () => {
    if (path === '/') return;
    const parts = path.split('/').filter(Boolean);
    parts.pop();
    navigate('/' + parts.join('/'));
  };

  const node = getNode(fs, path);
  const isDir = node?.type === 'dir';
  const items = node && node.type === 'dir' ? listDir(node, showHidden) : [];

  const openItem = (name: string, child: FsNode) => {
    const full = joinPath(path, name);
    if (child.type === 'dir') navigate(full);
    else onOpenFile(full);
  };

  const onRowKey = (e: ReactKeyboardEvent<HTMLDivElement>, name: string, child: FsNode) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelected(name);
      openItem(name, child);
    }
  };

  const trail = crumbs(path);

  return (
    <div className="fm">
      <aside className="fm-side" aria-label="Places">
        {SHORTCUTS.map((item) => {
          const Icon = item.icon;
          const active = path === item.path || path.startsWith(item.path + '/');
          return (
            <button
              key={item.path}
              type="button"
              className={`fm-place ${active ? 'is-current' : ''}`}
              onClick={() => navigate(item.path)}
            >
              <Icon size={16} strokeWidth={1.9} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </aside>

      <section className="fm-main">
        <div className="fm-bar">
          <div className="fm-nav">
            <button
              type="button"
              className="icon-btn"
              aria-label="Back"
              title="Back"
              onClick={goBack}
              disabled={histIndex <= 0}
            >
              <ArrowLeft size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Forward"
              title="Forward"
              onClick={goForward}
              disabled={histIndex >= history.length - 1}
            >
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Up one folder"
              title="Up"
              onClick={goUp}
              disabled={path === '/'}
            >
              <ArrowUp size={16} />
            </button>
          </div>
          <nav className="fm-crumbs" aria-label="Current path">
            {trail.map((crumb, index) => (
              <span className="fm-crumb" key={crumb.path}>
                {index > 0 ? <ChevronRight size={13} className="fm-crumb-sep" /> : null}
                <button
                  type="button"
                  onClick={() => navigate(crumb.path)}
                  aria-current={crumb.path === path ? 'page' : undefined}
                >
                  {crumb.label}
                </button>
              </span>
            ))}
          </nav>
        </div>

        <div className="fm-cols" aria-hidden="true">
          <span>Name</span>
          <span>Size</span>
          <span>Type</span>
          <span>Modified</span>
        </div>

        <div className="fm-list" role="list" aria-label="Folder contents">
          {!isDir ? (
            <div className="fm-empty">
              <Folder size={34} strokeWidth={1.4} />
              <p>This folder no longer exists.</p>
              <button type="button" className="btn" onClick={() => navigate('/home/kali')}>
                Back to Home
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="fm-empty">
              <Folder size={34} strokeWidth={1.4} />
              <p>This folder is empty.</p>
              <span>
                Create files from Terminal with <code>touch name.txt</code> or{' '}
                <code>echo hi &gt; name.txt</code>.
              </span>
            </div>
          ) : (
            items.map(([name, child]) => {
              const isFolder = child.type === 'dir';
              const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() ?? '' : '';
              return (
                <div
                  key={name}
                  className={`fm-row ${selected === name ? 'is-selected' : ''}`}
                  role="listitem"
                  tabIndex={0}
                  aria-label={`${name}, ${isFolder ? 'folder' : fileTypeLabel(child, name)}`}
                  onClick={(e) => {
                    setSelected(name);
                    if (coarse && e.detail === 1) openItem(name, child);
                  }}
                  onDoubleClick={() => {
                    if (!coarse) openItem(name, child);
                  }}
                  onKeyDown={(e) => onRowKey(e, name, child)}
                >
                  <span className="fm-name">
                    {isFolder ? (
                      <Folder size={18} strokeWidth={1.8} className="fm-ico fm-ico--dir" />
                    ) : ext === 'md' || ext === 'txt' ? (
                      <FileText size={18} strokeWidth={1.8} className={`fm-ico fm-ico--${ext || 'txt'}`} />
                    ) : (
                      <File size={18} strokeWidth={1.8} className="fm-ico" />
                    )}
                    <span className="fm-name-text">{name}</span>
                  </span>
                  <span className="fm-cell">{isFolder ? '—' : humanSize(fileSize(child))}</span>
                  <span className="fm-cell">{fileTypeLabel(child, name)}</span>
                  <span className="fm-cell">{MODIFIED}</span>
                </div>
              );
            })
          )}
        </div>

        <footer className="fm-foot">
          <span>
            {items.length} {items.length === 1 ? 'item' : 'items'}
            {isDir ? '' : ' · path not found'}
          </span>
          <button
            type="button"
            className="fm-hidden-toggle"
            onClick={() => setShowHidden((v) => !v)}
            aria-pressed={showHidden}
          >
            {showHidden ? <Eye size={14} strokeWidth={2} /> : <EyeOff size={14} strokeWidth={2} />}
            <span>{showHidden ? 'Hidden shown' : 'Hidden files'}</span>
          </button>
        </footer>
      </section>
    </div>
  );
}
