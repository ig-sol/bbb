import React, { useEffect } from 'react';
import {
  AnnotationTool,
  COLOR_PALETTE,
  THICKNESS_OPTIONS,
} from '../sync/protocol';

export interface AnnotationToolbarProps {
  tool: AnnotationTool;
  color: string;
  widthRatio: number;
  canUndo: boolean;
  canClear: boolean;
  onSelectTool: (tool: AnnotationTool) => void;
  onSelectColor: (color: string) => void;
  onSelectWidthRatio: (ratio: number) => void;
  onUndo: () => void;
  onClearAll: () => void;
  onClose: () => void;
}

const TOOL_ITEMS: ReadonlyArray<{ id: AnnotationTool; label: string; icon: React.ReactNode }> = [
  {
    id: 'pen',
    label: 'Bút vẽ',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    ),
  },
  {
    id: 'arrow',
    label: 'Mũi tên',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 19 19 5" />
        <path d="M10 5h9v9" />
      </svg>
    ),
  },
  {
    id: 'rect',
    label: 'Hình chữ nhật',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="5" width="16" height="14" rx="1.5" />
      </svg>
    ),
  },
  {
    id: 'ellipse',
    label: 'Hình tròn / Elip',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <ellipse cx="12" cy="12" rx="9" ry="6.5" />
      </svg>
    ),
  },
  {
    id: 'eraser',
    label: 'Tẩy từng nét',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
        <path d="M22 21H7" />
        <path d="m5 11 9 9" />
      </svg>
    ),
  },
];

const dividerStyle: React.CSSProperties = {
  width: '1px',
  height: '20px',
  backgroundColor: 'rgba(255, 255, 255, 0.2)',
  margin: '0 2px',
  flexShrink: 0,
};

function iconButtonStyle(active: boolean, disabled = false): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '30px',
    height: '30px',
    padding: 0,
    border: active ? '1px solid rgba(255, 255, 255, 0.65)' : '1px solid transparent',
    borderRadius: '8px',
    backgroundColor: active ? '#dc2626' : 'transparent',
    color: disabled ? 'rgba(255, 255, 255, 0.35)' : '#f8fafc',
    cursor: disabled ? 'not-allowed' : 'pointer',
    flexShrink: 0,
    transition: 'background-color 120ms ease',
  };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export const AnnotationToolbar: React.FC<AnnotationToolbarProps> = ({
  tool,
  color,
  widthRatio,
  canUndo,
  canClear,
  onSelectTool,
  onSelectColor,
  onSelectWidthRatio,
  onUndo,
  onClearAll,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && canUndo) {
        e.preventDefault();
        onUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canUndo, onUndo, onClose]);

  return (
    <div
      role="toolbar"
      aria-label="Thanh công cụ chú thích chia sẻ màn hình"
      data-test="kotoraScreenshareAnnotationToolbar"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        top: '10px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: '4px',
        maxWidth: 'calc(100% - 108px)',
        padding: '5px 8px',
        borderRadius: '12px',
        backgroundColor: 'rgba(15, 23, 42, 0.9)',
        backdropFilter: 'blur(8px)',
        border: '1px solid rgba(255, 255, 255, 0.18)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        pointerEvents: 'auto',
        userSelect: 'none',
      }}
    >
      {TOOL_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          title={item.label}
          aria-label={item.label}
          aria-pressed={tool === item.id}
          data-test={`kotoraAnnotateTool-${item.id}`}
          onClick={() => onSelectTool(item.id)}
          style={iconButtonStyle(tool === item.id)}
        >
          {item.icon}
        </button>
      ))}

      <span style={dividerStyle} aria-hidden="true" />

      {COLOR_PALETTE.map((swatch) => {
        const selected = color.toLowerCase() === swatch.hex.toLowerCase();
        return (
          <button
            key={swatch.hex}
            type="button"
            title={`Màu ${swatch.label}`}
            aria-label={`Màu ${swatch.label}`}
            aria-pressed={selected}
            onClick={() => {
              onSelectColor(swatch.hex);
              if (tool === 'eraser') onSelectTool('pen');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '24px',
              height: '24px',
              padding: 0,
              borderRadius: '999px',
              border: selected ? '2px solid #f8fafc' : '1px solid rgba(255, 255, 255, 0.35)',
              backgroundColor: 'transparent',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                width: '14px',
                height: '14px',
                borderRadius: '999px',
                backgroundColor: swatch.hex,
                border: swatch.hex === '#111827' ? '1px solid rgba(255, 255, 255, 0.45)' : 'none',
              }}
            />
          </button>
        );
      })}

      <span style={dividerStyle} aria-hidden="true" />

      {THICKNESS_OPTIONS.map((opt) => {
        const selected = Math.abs(widthRatio - opt.ratio) < 0.0005;
        return (
          <button
            key={opt.label}
            type="button"
            title={`Độ dày: ${opt.label}`}
            aria-label={`Độ dày: ${opt.label}`}
            aria-pressed={selected}
            onClick={() => onSelectWidthRatio(opt.ratio)}
            style={iconButtonStyle(selected)}
          >
            <span
              style={{
                width: `${opt.dotPx}px`,
                height: `${opt.dotPx}px`,
                borderRadius: '999px',
                backgroundColor: '#f8fafc',
              }}
            />
          </button>
        );
      })}

      <span style={dividerStyle} aria-hidden="true" />

      <button
        type="button"
        title="Hoàn tác (Ctrl+Z)"
        aria-label="Hoàn tác"
        disabled={!canUndo}
        data-test="kotoraAnnotateUndo"
        onClick={onUndo}
        style={iconButtonStyle(false, !canUndo)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 14 4 9l5-5" />
          <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />
        </svg>
      </button>

      <button
        type="button"
        title="Xóa tất cả nét vẽ"
        aria-label="Xóa tất cả nét vẽ"
        disabled={!canClear}
        data-test="kotoraAnnotateClear"
        onClick={onClearAll}
        style={iconButtonStyle(false, !canClear)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
        </svg>
      </button>

      <button
        type="button"
        title="Thoát chế độ vẽ (Esc)"
        aria-label="Thoát chế độ vẽ"
        data-test="kotoraAnnotateClose"
        onClick={onClose}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          height: '30px',
          padding: '0 10px',
          marginLeft: '2px',
          border: 'none',
          borderRadius: '8px',
          backgroundColor: 'rgba(220, 38, 38, 0.9)',
          color: '#ffffff',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <span>Thoát vẽ</span>
      </button>
    </div>
  );
};
