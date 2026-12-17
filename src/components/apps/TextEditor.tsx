import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { FileText, RotateCcw, Save } from 'lucide-react';
import {
  fileTypeLabel,
  getNode,
  pathBase,
  prettyPath,
} from '../../vm/filesystem';
import { LOCAL_HOME } from '../../vm/lab';
import type { FsNode } from '../../vm/types';

interface TextEditorProps {
  fs: FsNode;
  path: string;
  onSave: (path: string, content: string) => void;
  onToast: (text: string, kind?: 'success' | 'info') => void;
  onTitle: (title: string) => void;
}

function caretFor(value: string, pos: number): { ln: number; col: number } {
  const upto = value.slice(0, Math.max(0, pos));
  const parts = upto.split('\n');
  return { ln: parts.length, col: (parts[parts.length - 1]?.length ?? 0) + 1 };
}

export function TextEditor({ fs, path, onSave, onToast, onTitle }: TextEditorProps) {
  const node = getNode(fs, path);
  const content = node && node.type === 'file' ? node.content : null;
  const [draft, setDraft] = useState(content ?? '');
  const [baseline, setBaseline] = useState(content ?? '');
  const [caret, setCaret] = useState({ ln: 1, col: 1 });
  const pathRef = useRef(path);

  useEffect(() => {
    onTitle(`${pathBase(path)} — Text Editor`);
  }, [path, onTitle]);

  useEffect(() => {
    if (pathRef.current !== path) {
      pathRef.current = path;
      const next = content ?? '';
      setDraft(next);
      setBaseline(next);
      setCaret({ ln: 1, col: 1 });
      return;
    }
    if (content !== null && content !== baseline) {
      if (draft === baseline) setDraft(content);
      setBaseline(content);
    }
  }, [path, content, baseline, draft]);

  const dirty = content !== null && draft !== baseline;

  const save = () => {
    if (!dirty) return;
    onSave(path, draft);
    setBaseline(draft);
    onToast(`Saved ${pathBase(path)}`, 'info');
  };

  const updateCaret = (value: string, pos: number) => {
    setCaret(caretFor(value, pos));
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  };

  if (content === null) {
    return (
      <div className="editor editor--missing">
        <FileText size={36} strokeWidth={1.4} />
        <h3>This file no longer exists.</h3>
        <p>
          Create it again from Terminal, or open another file from Files.
        </p>
      </div>
    );
  }

  const typeLabel = fileTypeLabel(node as NonNullable<typeof node>, pathBase(path));

  return (
    <div className="editor">
      <div className="editor-bar">
        <span className="editor-path">{prettyPath(path, LOCAL_HOME)}</span>
        <div className="editor-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setDraft(baseline);
              setCaret({ ln: 1, col: 1 });
            }}
            disabled={!dirty}
          >
            <RotateCcw size={14} strokeWidth={2} />
            <span>Discard</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={!dirty}>
            <Save size={14} strokeWidth={2} />
            <span>Save</span>
          </button>
        </div>
      </div>
      <textarea
        className="editor-area"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          updateCaret(e.target.value, e.target.selectionStart);
        }}
        onSelect={(e) => updateCaret(e.currentTarget.value, e.currentTarget.selectionStart)}
        onKeyUp={(e) => updateCaret(e.currentTarget.value, e.currentTarget.selectionStart)}
        onClick={(e) => updateCaret(e.currentTarget.value, e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
        spellCheck={false}
        aria-label={`Editing ${pathBase(path)}`}
      />
      <footer className="editor-status">
        <span className={dirty ? 'editor-dirty' : 'editor-clean'}>
          {dirty ? '● Unsaved changes' : 'Saved to virtual disk'}
        </span>
        <span className="editor-status-meta">
          Ln {caret.ln}, Col {caret.col} · UTF-8 · {typeLabel} · Ctrl+S to save
        </span>
      </footer>
    </div>
  );
}
