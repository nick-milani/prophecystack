'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';

interface EvaluationBreakdown {
  promptQuality: number;
  workflowFeasibility: number;
  integrationCheck: number;
  outputQuality: number;
  viralPotential: number;
}

interface Template {
  id: string;
  templateId: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  sfSymbol: string;
  viralAngle: string | null;
  isActive: boolean;
  isBuiltIn: boolean;
  generatedByAi: boolean;
  generatedAt: string | null;
  usageCount: number;
  shareCount: number;
  executionCount: number;
  averageRating: number;
  ratingCount: number;
  evaluationScore: number | null;
  evaluationPassed: boolean | null;
  evaluationAttempts: number | null;
  evaluationBreakdown: EvaluationBreakdown | null;
  evaluationIssues: string[] | null;
  evaluationSuggestions: string[] | null;
  evaluationMockOutput: { headline: string; preview: string; items?: { label: string; sublabel?: string }[] } | null;
  evaluatedAt: string | null;
  evaluatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Stats {
  total: number;
  avgScore: number;
  passed: number;
  failed: number;
  unevaluated: number;
}

type FilterStatus = 'all' | 'active' | 'inactive' | 'passed' | 'failed';
type SortBy = 'score' | 'name' | 'created' | 'executions';
type SortOrder = 'asc' | 'desc';

export default function AdminTemplatesPage() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('created');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  // Selected templates for batch operations
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectAll, setSelectAll] = useState(false);

  // Expanded template (shows full eval details)
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Processing state
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingCount, setGeneratingCount] = useState(0); // Number of templates currently being generated
  const [generatingStatuses, setGeneratingStatuses] = useState<Map<number, string>>(new Map()); // Status for each placeholder
  const [isBatchEvaluating, setIsBatchEvaluating] = useState(false);

  // Generation options
  const [generateCount, setGenerateCount] = useState(5);
  const [generateCategory, setGenerateCategory] = useState('');
  const [skipEvaluation, setSkipEvaluation] = useState(false);

  const fetchTemplates = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (filterStatus !== 'all') params.set('status', filterStatus);
      if (filterCategory) params.set('category', filterCategory);
      if (searchQuery) params.set('search', searchQuery);
      params.set('sort', sortBy);
      params.set('order', sortOrder);

      const res = await fetch(`/api/admin/templates?${params}`);
      if (res.status === 403) {
        router.push('/');
        return;
      }
      if (!res.ok) throw new Error('Failed to fetch templates');

      const data = await res.json();
      setTemplates(data.templates);
      setStats(data.stats);
      setIsAdmin(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, [filterStatus, filterCategory, searchQuery, sortBy, sortOrder, router]);

  useEffect(() => {
    if (sessionStatus === 'loading') return;
    if (!session?.user?.id) {
      router.push('/login?callbackUrl=/admin/templates');
      return;
    }
    fetchTemplates();
  }, [session, sessionStatus, router, fetchTemplates]);

  // Toggle selection
  const toggleSelection = (id: string) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  // Toggle select all
  const toggleSelectAll = () => {
    if (selectAll) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(templates.map(t => t.id)));
    }
    setSelectAll(!selectAll);
  };

  // Single evaluation
  const evaluateTemplate = async (id: string, improve: boolean = false) => {
    setProcessingIds(prev => new Set(prev).add(id));
    try {
      const res = await fetch(`/api/admin/templates/${id}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ improve }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: 'Evaluation failed' }));
        const errorMessage = errorData.error || errorData.details || `Evaluation failed (${res.status})`;
        console.error('Evaluation error response:', errorData);
        throw new Error(errorMessage);
      }
      await fetchTemplates();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Evaluation failed';
      setError(errorMessage);
      console.error('Evaluation error:', err);
    } finally {
      setProcessingIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // Batch evaluation
  const evaluateBatch = async (improve: boolean = false) => {
    if (selectedIds.size === 0) return;
    setIsBatchEvaluating(true);
    try {
      const res = await fetch('/api/admin/templates/evaluate-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateIds: Array.from(selectedIds),
          improve,
          force: true,
        }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: 'Batch evaluation failed' }));
        const errorMessage = errorData.error || errorData.details || `Batch evaluation failed (${res.status})`;
        console.error('Batch evaluation error response:', errorData);
        throw new Error(errorMessage);
      }
      const result = await res.json();
      alert(`Evaluated ${result.summary.total} templates. Passed: ${result.summary.passed}, Failed: ${result.summary.failed}`);
      await fetchTemplates();
      setSelectedIds(new Set());
      setSelectAll(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch evaluation failed');
    } finally {
      setIsBatchEvaluating(false);
    }
  };

  // Generate new templates
  const generateTemplates = async () => {
    setIsGenerating(true);
    setGeneratingCount(generateCount);
    // Initialize statuses for each placeholder
    const initialStatuses = new Map<number, string>();
    for (let i = 0; i < generateCount; i++) {
      initialStatuses.set(i, 'Generating...');
    }
    setGeneratingStatuses(initialStatuses);
    
    // Update statuses progressively - estimate ~15-20 seconds per template with evaluation
    const estimatedTimePerTemplate = skipEvaluation ? 8000 : 20000;
    const updateIntervals: NodeJS.Timeout[] = [];
    
    // Update all templates to "Evaluating..." after a delay (if not skipping evaluation)
    if (!skipEvaluation) {
      const evalInterval = setTimeout(() => {
        setGeneratingStatuses(prev => {
          const next = new Map(prev);
          next.forEach((status, index) => {
            if (status === 'Generating...') {
              next.set(index, 'Evaluating...');
            }
          });
          return next;
        });
      }, 5000);
      updateIntervals.push(evalInterval);
    }
    
    // Update to "Saving..." after more time
    const saveInterval = setTimeout(() => {
      setGeneratingStatuses(prev => {
        const next = new Map(prev);
        next.forEach((status, index) => {
          if (status !== 'Complete' && status !== 'Failed' && status !== 'Taking longer...') {
            next.set(index, 'Saving...');
          }
        });
        return next;
      });
    }, skipEvaluation ? 5000 : 15000);
    updateIntervals.push(saveInterval);
    
    // Add a "taking longer" message if it's been a while
    const longWaitInterval = setTimeout(() => {
      setGeneratingStatuses(prev => {
        const next = new Map(prev);
        next.forEach((status, index) => {
          if (status === 'Saving...') {
            next.set(index, 'Taking longer...');
          }
        });
        return next;
      });
    }, estimatedTimePerTemplate * generateCount * 0.8); // 80% of estimated total time
    updateIntervals.push(longWaitInterval);
    
    // Set a maximum timeout (5 minutes)
    const maxTimeout = 5 * 60 * 1000;
    const timeoutId = setTimeout(() => {
      setGeneratingStatuses(prev => {
        const next = new Map(prev);
        next.forEach((status, index) => {
          if (status !== 'Complete' && status !== 'Failed') {
            next.set(index, 'Timeout - Please check server');
          }
        });
        return next;
      });
    }, maxTimeout);
    
    try {
      const controller = new AbortController();
      const fetchTimeout = setTimeout(() => {
        controller.abort();
      }, maxTimeout + 10000); // Abort fetch 10s after timeout message
      
      const res = await fetch('/api/admin/templates/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count: generateCount,
          category: generateCategory || undefined,
          skipEvaluation,
        }),
        signal: controller.signal,
      });
      
      clearTimeout(fetchTimeout);
      
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: 'Generation failed' }));
        throw new Error(errorData.error || errorData.details || `Generation failed (${res.status})`);
      }
      const result = await res.json();
      
      // Mark all as complete
      setGeneratingStatuses(prev => {
        const next = new Map(prev);
        next.forEach((_, index) => {
          next.set(index, 'Complete');
        });
        return next;
      });
      
      // Wait a moment before refreshing to show "Complete" status
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      alert(`Generated ${result.generated} templates (${result.failed} failed). Average score: ${result.averageScore}`);
      await fetchTemplates();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Generation failed';
      setError(errorMessage);
      console.error('Generation error:', err);
      
      // Mark all as failed
      setGeneratingStatuses(prev => {
        const next = new Map(prev);
        next.forEach((_, index) => {
          if (err instanceof Error && err.name === 'AbortError') {
            next.set(index, 'Timeout - Request cancelled');
          } else {
            next.set(index, 'Failed');
          }
        });
        return next;
      });
    } finally {
      // Clear all intervals and timeout
      updateIntervals.forEach(interval => clearTimeout(interval));
      clearTimeout(timeoutId);
      // Clear placeholders after a delay
      setTimeout(() => {
        setIsGenerating(false);
        setGeneratingCount(0);
        setGeneratingStatuses(new Map());
      }, 2000);
    }
  };

  // Toggle active status
  const toggleActive = async (id: string, currentStatus: boolean) => {
    setProcessingIds(prev => new Set(prev).add(id));
    try {
      // TODO: Add API endpoint for this
      await fetchTemplates();
    } finally {
      setProcessingIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const getScoreColor = (score: number | null) => {
    if (score === null) return '#666';
    if (score >= 80) return '#22c55e';
    if (score >= 70) return '#84cc16';
    if (score >= 50) return '#eab308';
    return '#ef4444';
  };

  const categories = ['social', 'money', 'entertainment', 'daily', 'petty', 'dating', 'briefings'];

  if (sessionStatus === 'loading' || isLoading) {
    return (
      <div style={{ padding: '2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  if (!isAdmin) return null;

  return (
    <>
      <style>{`
        @keyframes shimmer {
          0% {
            background-position: -200% 0;
          }
          100% {
            background-position: 200% 0;
          }
        }
      `}</style>
      <div style={{ padding: '2rem 2.5rem', minHeight: '100vh', background: '#0a0a0f' }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: '2rem' }}>
          <Link href="/admin" style={{ color: '#9a9ab5', textDecoration: 'none', fontSize: '0.875rem' }}>
            ← Back to Admin
          </Link>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.5rem' }}>
            🧪 Template Evaluations
          </h1>
        </div>

        {/* Stats */}
        {stats && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
            {[
              { label: 'Total', value: stats.total, color: '#f2f2ff' },
              { label: 'Avg Score', value: stats.avgScore, color: getScoreColor(stats.avgScore) },
              { label: 'Passed', value: stats.passed, color: '#22c55e' },
              { label: 'Failed', value: stats.failed, color: '#ef4444' },
              { label: 'Unevaluated', value: stats.unevaluated, color: '#666' },
            ].map(stat => (
              <div
                key={stat.label}
                style={{
                  background: 'rgba(31, 41, 55, 0.95)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '12px',
                  padding: '1rem',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: stat.color }}>{stat.value}</div>
                <div style={{ fontSize: '0.75rem', color: '#9a9ab5', textTransform: 'uppercase' }}>{stat.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Generation Panel */}
        <div
          style={{
            background: 'rgba(31, 41, 55, 0.95)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '12px',
            padding: '1.5rem',
            marginBottom: '1.5rem',
          }}
        >
          <h3 style={{ color: '#00ff41', margin: '0 0 1rem 0', fontSize: '1rem' }}>Generate New Templates</h3>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ color: '#9a9ab5', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Count:
              <input
                type="number"
                min={1}
                max={20}
                value={generateCount}
                onChange={(e) => setGenerateCount(parseInt(e.target.value) || 5)}
                style={{
                  width: '60px',
                  padding: '0.5rem',
                  background: '#1a1a2e',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: '6px',
                  color: '#f2f2ff',
                }}
              />
            </label>
            <select
              value={generateCategory}
              onChange={(e) => setGenerateCategory(e.target.value)}
              style={{
                padding: '0.5rem',
                background: '#1a1a2e',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: '6px',
                color: '#f2f2ff',
              }}
            >
              <option value="">Any Category</option>
              {categories.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <label style={{ color: '#9a9ab5', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                type="checkbox"
                checked={skipEvaluation}
                onChange={(e) => setSkipEvaluation(e.target.checked)}
              />
              Skip Evaluation
            </label>
            <button
              onClick={generateTemplates}
              disabled={isGenerating}
              style={{
                padding: '0.5rem 1rem',
                background: isGenerating ? '#333' : '#00ff41',
                border: 'none',
                borderRadius: '6px',
                color: '#0a0a0f',
                fontWeight: 600,
                cursor: isGenerating ? 'not-allowed' : 'pointer',
              }}
            >
              {isGenerating ? 'Generating...' : '✨ Generate'}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div
          style={{
            display: 'flex',
            gap: '1rem',
            marginBottom: '1.5rem',
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            placeholder="Search templates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: 1,
              minWidth: '200px',
              padding: '0.5rem 1rem',
              background: '#1a1a2e',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '8px',
              color: '#f2f2ff',
            }}
          />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as FilterStatus)}
            style={{
              padding: '0.5rem 1rem',
              background: '#1a1a2e',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '8px',
              color: '#f2f2ff',
            }}
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="passed">Passed</option>
            <option value="failed">Failed</option>
          </select>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            style={{
              padding: '0.5rem 1rem',
              background: '#1a1a2e',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '8px',
              color: '#f2f2ff',
            }}
          >
            <option value="">All Categories</option>
            {categories.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={`${sortBy}-${sortOrder}`}
            onChange={(e) => {
              const [by, order] = e.target.value.split('-') as [SortBy, SortOrder];
              setSortBy(by);
              setSortOrder(order);
            }}
            style={{
              padding: '0.5rem 1rem',
              background: '#1a1a2e',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '8px',
              color: '#f2f2ff',
            }}
          >
            <option value="created-desc">Newest First</option>
            <option value="created-asc">Oldest First</option>
            <option value="score-desc">Highest Score</option>
            <option value="score-asc">Lowest Score</option>
            <option value="name-asc">Name A-Z</option>
            <option value="executions-desc">Most Used</option>
          </select>
        </div>

        {/* Batch Actions */}
        {selectedIds.size > 0 && (
          <div
            style={{
              background: 'rgba(0, 255, 65, 0.1)',
              border: '1px solid rgba(0, 255, 65, 0.3)',
              borderRadius: '8px',
              padding: '1rem',
              marginBottom: '1.5rem',
              display: 'flex',
              gap: '1rem',
              alignItems: 'center',
            }}
          >
            <span style={{ color: '#00ff41', fontWeight: 600 }}>
              {selectedIds.size} selected
            </span>
            <button
              onClick={() => evaluateBatch(false)}
              disabled={isBatchEvaluating}
              style={{
                padding: '0.4rem 0.8rem',
                background: '#1a1a2e',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: '6px',
                color: '#f2f2ff',
                cursor: isBatchEvaluating ? 'not-allowed' : 'pointer',
              }}
            >
              {isBatchEvaluating ? 'Processing...' : '🔄 Re-evaluate'}
            </button>
            <button
              onClick={() => evaluateBatch(true)}
              disabled={isBatchEvaluating}
              style={{
                padding: '0.4rem 0.8rem',
                background: '#1a1a2e',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: '6px',
                color: '#f2f2ff',
                cursor: isBatchEvaluating ? 'not-allowed' : 'pointer',
              }}
            >
              {isBatchEvaluating ? 'Processing...' : '✨ Improve & Re-evaluate'}
            </button>
            <button
              onClick={() => { setSelectedIds(new Set()); setSelectAll(false); }}
              style={{
                padding: '0.4rem 0.8rem',
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: '6px',
                color: '#9a9ab5',
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          </div>
        )}

        {/* Error */}
        {error && (
          <div
            style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '8px',
              padding: '1rem',
              marginBottom: '1.5rem',
              color: '#ef4444',
            }}
          >
            {error}
            <button
              onClick={() => setError(null)}
              style={{ marginLeft: '1rem', background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Table */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'rgba(31, 41, 55, 0.95)', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                <th style={{ padding: '1rem', textAlign: 'left' }}>
                  <input
                    type="checkbox"
                    checked={selectAll}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase' }}>Template</th>
                <th style={{ padding: '1rem', textAlign: 'center', color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase' }}>Score</th>
                <th style={{ padding: '1rem', textAlign: 'center', color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase' }}>Status</th>
                <th style={{ padding: '1rem', textAlign: 'center', color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase' }}>Usage</th>
                <th style={{ padding: '1rem', textAlign: 'center', color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase' }}>Rating</th>
                <th style={{ padding: '1rem', textAlign: 'right', color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {/* Placeholder rows while generating - shown at top */}
              {isGenerating && generatingCount > 0 && Array.from({ length: generatingCount }).map((_, index) => {
                const status = generatingStatuses.get(index) || 'Generating...';
                let statusColor = '#00ff41'; // Default green for in-progress
                if (status === 'Complete') {
                  statusColor = '#22c55e';
                } else if (status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) {
                  statusColor = '#ef4444';
                } else if (status === 'Taking longer...' || status.includes('longer')) {
                  statusColor = '#eab308'; // Yellow for taking longer
                }
                return (
                  <tr
                    key={`generating-${index}`}
                    style={{
                      background: 'rgba(0, 255, 65, 0.02)',
                      borderBottom: '1px solid rgba(255,255,255,0.05)',
                      opacity: (status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 0.5 : 0.8,
                    }}
                  >
                    <td style={{ padding: '1rem' }}>
                      <div style={{ width: '16px', height: '16px' }} />
                    </td>
                    <td style={{ padding: '1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <span style={{ fontSize: '1.5rem', opacity: 0.5 }}>🔮</span>
                        <div>
                          <div style={{ 
                            color: '#9a9ab5', 
                            fontWeight: 500,
                            background: 'linear-gradient(90deg, #9a9ab5 0%, #6b6b80 50%, #9a9ab5 100%)',
                            backgroundSize: '200% 100%',
                            animation: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'none' : 'shimmer 1.5s infinite',
                            width: '150px',
                            height: '16px',
                            borderRadius: '4px',
                          }} />
                          <div style={{ 
                            color: '#6b6b80', 
                            fontSize: '0.75rem',
                            marginTop: '4px',
                            background: 'linear-gradient(90deg, #6b6b80 0%, #4b4b60 50%, #6b6b80 100%)',
                            backgroundSize: '200% 100%',
                            animation: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'none' : 'shimmer 1.5s infinite',
                            width: '100px',
                            height: '12px',
                            borderRadius: '4px',
                          }} />
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center' }}>
                      <div style={{ 
                        display: 'inline-block',
                        width: '40px',
                        height: '20px',
                        background: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'transparent' : 'linear-gradient(90deg, #6b6b80 0%, #4b4b60 50%, #6b6b80 100%)',
                        backgroundSize: '200% 100%',
                            animation: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'none' : 'shimmer 1.5s infinite',
                        borderRadius: '4px',
                      }} />
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center' }}>
                      <span style={{ 
                        color: statusColor,
                        fontSize: '0.75rem',
                        fontWeight: 500,
                      }}>
                        {status}
                      </span>
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center' }}>
                      <div style={{ 
                        display: 'inline-block',
                        width: '30px',
                        height: '16px',
                        background: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'transparent' : 'linear-gradient(90deg, #6b6b80 0%, #4b4b60 50%, #6b6b80 100%)',
                        backgroundSize: '200% 100%',
                            animation: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'none' : 'shimmer 1.5s infinite',
                        borderRadius: '4px',
                      }} />
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center' }}>
                      <div style={{ 
                        display: 'inline-block',
                        width: '50px',
                        height: '16px',
                        background: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'transparent' : 'linear-gradient(90deg, #6b6b80 0%, #4b4b60 50%, #6b6b80 100%)',
                        backgroundSize: '200% 100%',
                            animation: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'none' : 'shimmer 1.5s infinite',
                        borderRadius: '4px',
                      }} />
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'right' }}>
                      <div style={{ 
                        display: 'inline-flex',
                        gap: '0.5rem',
                        justifyContent: 'flex-end',
                      }}>
                        <div style={{ 
                          width: '32px',
                          height: '32px',
                          background: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'transparent' : 'linear-gradient(90deg, #1a1a2e 0%, #2a2a3e 50%, #1a1a2e 100%)',
                          backgroundSize: '200% 100%',
                            animation: (status === 'Complete' || status === 'Failed' || status.includes('Timeout') || status.includes('cancelled')) ? 'none' : 'shimmer 1.5s infinite',
                          borderRadius: '4px',
                        }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
              {templates.map((template) => (
                <>
                  <tr
                    key={template.id}
                    style={{
                      background: expandedId === template.id ? 'rgba(0, 255, 65, 0.05)' : 'transparent',
                      borderBottom: '1px solid rgba(255,255,255,0.05)',
                      cursor: 'pointer',
                    }}
                    onClick={() => setExpandedId(expandedId === template.id ? null : template.id)}
                  >
                    <td style={{ padding: '1rem' }} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(template.id)}
                        onChange={() => toggleSelection(template.id)}
                      />
                    </td>
                    <td style={{ padding: '1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <span style={{ fontSize: '1.5rem' }}>{template.icon}</span>
                        <div>
                          <div style={{ color: '#f2f2ff', fontWeight: 500 }}>{template.name}</div>
                          <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>
                            {template.category} • {template.generatedByAi ? 'AI Generated' : 'Built-in'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center' }}>
                      {template.evaluationScore !== null ? (
                        <span
                          style={{
                            padding: '0.25rem 0.5rem',
                            borderRadius: '4px',
                            fontWeight: 700,
                            fontSize: '0.875rem',
                            color: getScoreColor(template.evaluationScore),
                            background: `${getScoreColor(template.evaluationScore)}20`,
                          }}
                        >
                          {template.evaluationScore}
                        </span>
                      ) : (
                        <span style={{ color: '#666' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center' }}>
                      {template.evaluationPassed === null ? (
                        <span style={{ color: '#666', fontSize: '0.75rem' }}>Not evaluated</span>
                      ) : template.evaluationPassed ? (
                        <span style={{ color: '#22c55e' }}>✓ Passed</span>
                      ) : (
                        <span style={{ color: '#ef4444' }}>✗ Failed</span>
                      )}
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center', color: '#9a9ab5' }}>
                      {template.executionCount}
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'center' }}>
                      {template.ratingCount > 0 ? (
                        <span style={{ color: '#eab308' }}>
                          ⭐ {template.averageRating.toFixed(1)} ({template.ratingCount})
                        </span>
                      ) : (
                        <span style={{ color: '#666' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '1rem', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => evaluateTemplate(template.id, false)}
                          disabled={processingIds.has(template.id)}
                          title="Re-evaluate"
                          style={{
                            padding: '0.4rem 0.6rem',
                            background: '#1a1a2e',
                            border: '1px solid rgba(255,255,255,0.2)',
                            borderRadius: '4px',
                            color: '#9a9ab5',
                            cursor: processingIds.has(template.id) ? 'not-allowed' : 'pointer',
                            fontSize: '0.875rem',
                          }}
                        >
                          {processingIds.has(template.id) ? '...' : '🔄'}
                        </button>
                        <button
                          onClick={() => evaluateTemplate(template.id, true)}
                          disabled={processingIds.has(template.id)}
                          title="Improve & Re-evaluate"
                          style={{
                            padding: '0.4rem 0.6rem',
                            background: '#1a1a2e',
                            border: '1px solid rgba(255,255,255,0.2)',
                            borderRadius: '4px',
                            color: '#9a9ab5',
                            cursor: processingIds.has(template.id) ? 'not-allowed' : 'pointer',
                            fontSize: '0.875rem',
                          }}
                        >
                          {processingIds.has(template.id) ? '...' : '✨'}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {/* Expanded Details */}
                  {expandedId === template.id && (
                    <tr>
                      <td colSpan={7} style={{ padding: '0 1rem 1rem 1rem', background: 'rgba(0, 255, 65, 0.02)' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.5rem', marginTop: '1rem' }}>
                          {/* Description & Viral Angle */}
                          <div>
                            <h4 style={{ color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Description</h4>
                            <p style={{ color: '#f2f2ff', fontSize: '0.875rem', margin: 0 }}>{template.description}</p>
                            {template.viralAngle && (
                              <>
                                <h4 style={{ color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase', marginTop: '1rem', marginBottom: '0.5rem' }}>Viral Angle</h4>
                                <p style={{ color: '#00ff41', fontSize: '0.875rem', margin: 0, fontStyle: 'italic' }}>{template.viralAngle}</p>
                              </>
                            )}
                          </div>

                          {/* Score Breakdown */}
                          <div>
                            <h4 style={{ color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Score Breakdown</h4>
                            {template.evaluationBreakdown ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                {[
                                  { label: 'Prompts', value: template.evaluationBreakdown.promptQuality, max: 20 },
                                  { label: 'Workflow', value: template.evaluationBreakdown.workflowFeasibility, max: 25 },
                                  { label: 'Integrations', value: template.evaluationBreakdown.integrationCheck, max: 20 },
                                  { label: 'Output', value: template.evaluationBreakdown.outputQuality, max: 20 },
                                  { label: 'Viral', value: template.evaluationBreakdown.viralPotential, max: 15 },
                                ].map(item => (
                                  <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <span style={{ color: '#9a9ab5', fontSize: '0.75rem', width: '80px' }}>{item.label}</span>
                                    <div style={{ flex: 1, height: '8px', background: '#1a1a2e', borderRadius: '4px', overflow: 'hidden' }}>
                                      <div
                                        style={{
                                          width: `${(item.value / item.max) * 100}%`,
                                          height: '100%',
                                          background: getScoreColor(Math.round((item.value / item.max) * 100)),
                                          borderRadius: '4px',
                                        }}
                                      />
                                    </div>
                                    <span style={{ color: '#f2f2ff', fontSize: '0.75rem', width: '40px', textAlign: 'right' }}>{item.value}/{item.max}</span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p style={{ color: '#666', fontSize: '0.875rem', margin: 0 }}>Not evaluated</p>
                            )}
                          </div>

                          {/* Mock Output */}
                          <div>
                            <h4 style={{ color: '#9a9ab5', fontSize: '0.75rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Mock Output Preview</h4>
                            {template.evaluationMockOutput ? (
                              <div style={{ background: '#1a1a2e', borderRadius: '8px', padding: '1rem' }}>
                                <div style={{ color: '#00ff41', fontWeight: 600, marginBottom: '0.5rem' }}>
                                  {template.evaluationMockOutput.headline}
                                </div>
                                <div style={{ color: '#f2f2ff', fontSize: '0.875rem' }}>
                                  {template.evaluationMockOutput.preview}
                                </div>
                              </div>
                            ) : (
                              <p style={{ color: '#666', fontSize: '0.875rem', margin: 0 }}>No mock output</p>
                            )}
                          </div>
                        </div>

                        {/* Issues & Suggestions */}
                        {(template.evaluationIssues?.length || template.evaluationSuggestions?.length) && (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginTop: '1.5rem' }}>
                            {template.evaluationIssues && template.evaluationIssues.length > 0 && (
                              <div>
                                <h4 style={{ color: '#ef4444', fontSize: '0.75rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Issues</h4>
                                <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#f2f2ff', fontSize: '0.875rem' }}>
                                  {template.evaluationIssues.map((issue, i) => (
                                    <li key={i} style={{ marginBottom: '0.25rem' }}>{issue}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {template.evaluationSuggestions && template.evaluationSuggestions.length > 0 && (
                              <div>
                                <h4 style={{ color: '#eab308', fontSize: '0.75rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Suggestions</h4>
                                <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#f2f2ff', fontSize: '0.875rem' }}>
                                  {template.evaluationSuggestions.map((suggestion, i) => (
                                    <li key={i} style={{ marginBottom: '0.25rem' }}>{suggestion}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Meta */}
                        <div style={{ marginTop: '1rem', color: '#666', fontSize: '0.75rem' }}>
                          Evaluated {template.evaluatedAt ? new Date(template.evaluatedAt).toLocaleString() : 'never'} 
                          {template.evaluationAttempts && ` • ${template.evaluationAttempts} attempts`}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>

        {templates.length === 0 && (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#9a9ab5' }}>
            No templates found. Try adjusting filters or generate some!
          </div>
        )}
      </div>
    </div>
    </>
  );
}
