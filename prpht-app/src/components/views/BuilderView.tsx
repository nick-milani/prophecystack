'use client';

import { useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useNavigationStore, useBuilderStore, Breadcrumb } from '@/lib/store';
import { Breadcrumbs, TestProgressToast } from '@/components/molecules';

// Dynamically import builder components to avoid bundling issues
const BuilderHeader = dynamic(() => import('@/components/organisms/BuilderHeader').then(mod => ({ default: mod.BuilderHeader })), { ssr: false });
const Timeline = dynamic(() => import('@/components/organisms/Timeline').then(mod => ({ default: mod.Timeline })), { ssr: false });
const WorkflowView = dynamic(() => import('@/components/organisms/WorkflowView').then(mod => ({ default: mod.WorkflowView })), { ssr: false });
const CodePanel = dynamic(() => import('@/components/organisms/CodePanel').then(mod => ({ default: mod.CodePanel })), { ssr: false });

type ViewMode = 'steps' | 'workflow';

export const BuilderView = () => {
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { prophecyTitle, prophecyId, workspaceId, workspaceName, currentOpenStepId } = useBuilderStore();
  const [viewMode, setViewMode] = useState<ViewMode>('steps');
  const [codePanelWidth, setCodePanelWidth] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('prpht-code-panel-width');
      return saved ? parseInt(saved, 10) : 420;
    }
    return 420;
  });
  const resizeHandleRef = useRef<HTMLDivElement>(null);
  const builderBodyRef = useRef<HTMLDivElement>(null);
  const isResizingRef = useRef(false);

  useEffect(() => {
    setCurrentView('builder');
    const breadcrumbs: Breadcrumb[] = [
      { label: 'Prophecies', href: '/prophecies' },
    ];
    
    if (workspaceName && workspaceId) {
      breadcrumbs.push({ label: workspaceName, href: `/prophecies?workspace=${workspaceId}` });
    }
    
    breadcrumbs.push({ label: prophecyTitle });
    
    setBreadcrumbs(breadcrumbs);
  }, [setCurrentView, setBreadcrumbs, prophecyTitle, workspaceId, workspaceName]);

  // Resize functionality
  useEffect(() => {
    const handle = resizeHandleRef.current;
    const container = builderBodyRef.current;
    if (!handle || !container) return;

    let startX = 0;
    let startWidth = codePanelWidth;

    const handleMouseDown = (e: MouseEvent) => {
      if (!currentOpenStepId) return;
      isResizingRef.current = true;
      startX = e.clientX;
      startWidth = codePanelWidth;
      handle.style.background = '#00ff41';
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      e.preventDefault();
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return;
      const diff = e.clientX - startX;
      let newWidth = startWidth - diff;
      if (newWidth < 280) newWidth = 280;
      if (newWidth > 900) newWidth = 900;
      setCodePanelWidth(newWidth);
      localStorage.setItem('prpht-code-panel-width', `${newWidth}px`);
    };

    const handleMouseUp = () => {
      if (!isResizingRef.current) return;
      isResizingRef.current = false;
      if (handle) {
        handle.style.background = 'transparent';
      }
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    handle.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      handle.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [currentOpenStepId]); // Removed codePanelWidth from deps to prevent re-initialization

  const isPanelVisible = !!currentOpenStepId;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        overflow: 'hidden',
      }}
    >
      {/* Breadcrumbs */}
      <Breadcrumbs />

      {/* Builder Header */}
      <BuilderHeader />

      {/* View Mode Tabs */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0',
          padding: '0 1.5rem',
          borderBottom: '1px solid rgba(0,255,65,0.15)',
          background: 'rgba(0,0,0,0.3)',
        }}
      >
        <button
          onClick={() => setViewMode('steps')}
          style={{
            padding: '0.75rem 1.25rem',
            background: 'transparent',
            border: 'none',
            borderBottom: viewMode === 'steps' ? '2px solid #00ff41' : '2px solid transparent',
            color: viewMode === 'steps' ? '#00ff41' : '#9a9ab5',
            fontSize: '0.85rem',
            fontWeight: viewMode === 'steps' ? 600 : 400,
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
          onMouseEnter={(e) => {
            if (viewMode !== 'steps') {
              e.currentTarget.style.color = '#f2f2ff';
            }
          }}
          onMouseLeave={(e) => {
            if (viewMode !== 'steps') {
              e.currentTarget.style.color = '#9a9ab5';
            }
          }}
        >
          <span style={{ fontSize: '1rem' }}>☰</span>
          Steps
        </button>
        <button
          onClick={() => setViewMode('workflow')}
          style={{
            padding: '0.75rem 1.25rem',
            background: 'transparent',
            border: 'none',
            borderBottom: viewMode === 'workflow' ? '2px solid #00ff41' : '2px solid transparent',
            color: viewMode === 'workflow' ? '#00ff41' : '#9a9ab5',
            fontSize: '0.85rem',
            fontWeight: viewMode === 'workflow' ? 600 : 400,
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
          onMouseEnter={(e) => {
            if (viewMode !== 'workflow') {
              e.currentTarget.style.color = '#f2f2ff';
            }
          }}
          onMouseLeave={(e) => {
            if (viewMode !== 'workflow') {
              e.currentTarget.style.color = '#9a9ab5';
            }
          }}
        >
          <span style={{ fontSize: '1rem' }}>◇</span>
          Workflow
        </button>
      </div>

      {/* Builder Body */}
      <div
        ref={builderBodyRef}
        style={{
          display: 'grid',
          gridTemplateColumns: isPanelVisible
            ? `minmax(0, 1fr) 4px ${codePanelWidth}px`
            : 'minmax(0, 1fr) 0 0',
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* Main View (Timeline or Workflow) */}
        <div style={{ minWidth: 0, overflow: 'hidden' }}>
          {viewMode === 'steps' ? <Timeline /> : <WorkflowView />}
        </div>

        {/* Resize Handle */}
        <div
          ref={resizeHandleRef}
          style={{
            background: 'transparent',
            cursor: isPanelVisible ? 'col-resize' : 'default',
            position: 'relative',
            transition: 'background 0.2s ease',
            zIndex: 10,
            display: isPanelVisible ? 'block' : 'none',
          }}
          onMouseEnter={(e) => {
            if (isPanelVisible && !isResizingRef.current) {
              e.currentTarget.style.background = '#00ff41';
            }
          }}
          onMouseLeave={(e) => {
            if (isPanelVisible && !isResizingRef.current) {
              e.currentTarget.style.background = 'transparent';
            }
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: 0,
              bottom: 0,
              width: '2px',
              transform: 'translateX(-50%)',
              background: '#ffffff',
              opacity: 0.3,
              pointerEvents: 'none',
            }}
          />
        </div>

        {/* Code Panel (Right) */}
        {isPanelVisible && (
          <div style={{ minWidth: 0, overflow: 'hidden' }}>
            <CodePanel />
          </div>
        )}
      </div>

      {/* Test Progress Toast */}
      <TestProgressToast />
    </div>
  );
};

