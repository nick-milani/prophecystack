'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import toast from 'react-hot-toast';
import { useNavigationStore } from '@/lib/store';
import Link from 'next/link';

interface Template {
  id: string;
  templateId: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  viralAngle: string | null;
  isPinned: boolean;
  evaluationScore: number | null;
  evaluationPassed: boolean | null;
}

export default function TemplatesPage() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setCurrentView('templates');
    setBreadcrumbs([{ label: 'Templates' }]);
  }, [setCurrentView, setBreadcrumbs]);

  useEffect(() => {
    if (sessionStatus === 'loading') return;
    if (!session?.user?.id) {
      router.push('/login?callbackUrl=/templates');
      return;
    }
    fetchTemplates();
  }, [session, sessionStatus, router, filterCategory]);

  const fetchTemplates = async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (filterCategory) params.set('category', filterCategory);
      if (searchQuery) params.set('search', searchQuery);
      
      const response = await fetch(`/api/mobile/templates?${params}`);
      if (!response.ok) throw new Error('Failed to fetch templates');
      
      const data = await response.json();
      
      // Combine pinned and regular templates
      // Map template data to our Template interface
      // The API returns id as templateId, so we use that
      const allTemplates: Template[] = [
        ...(data.pinnedTemplates || []).map((t: any) => ({
          id: `template-${t.id}`, // Use a unique id for React keys
          templateId: t.id, // This is the actual templateId from the API
          name: t.name,
          description: t.description,
          category: t.category,
          icon: t.icon,
          viralAngle: t.viralAngle,
          isPinned: true,
          evaluationScore: null,
          evaluationPassed: null,
        })),
        ...(data.templates || []).map((t: any) => ({
          id: `template-${t.id}`,
          templateId: t.id,
          name: t.name,
          description: t.description,
          category: t.category,
          icon: t.icon,
          viralAngle: t.viralAngle,
          isPinned: false,
          evaluationScore: null,
          evaluationPassed: null,
        })),
      ];
      
      setTemplates(allTemplates);
    } catch (error) {
      console.error('Failed to load templates:', error);
      toast.error('Failed to load templates');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePinToggle = async (templateId: string, isPinned: boolean) => {
    try {
      const method = isPinned ? 'DELETE' : 'POST';
      const response = await fetch(`/api/mobile/templates/${templateId}/pin`, {
        method,
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to update pin status');
      }
      
      toast.success(isPinned ? 'Template unpinned' : 'Template pinned');
      
      // Update local state
      setTemplates(prev =>
        prev.map(t =>
          t.templateId === templateId ? { ...t, isPinned: !isPinned } : t
        )
      );
    } catch (error) {
      console.error('Pin toggle failed:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to update pin status');
    }
  };

  const handleCreateFromTemplate = (templateId: string) => {
    router.push(`/prophecies/create?template=${templateId}`);
  };

  const categories = ['social', 'money', 'entertainment', 'daily', 'petty', 'dating', 'briefings'];

  // Filter templates by search query (client-side)
  const filteredTemplates = templates.filter((template) => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return (
        template.name.toLowerCase().includes(query) ||
        template.description.toLowerCase().includes(query) ||
        template.category.toLowerCase().includes(query) ||
        (template.viralAngle && template.viralAngle.toLowerCase().includes(query))
      );
    }
    return true;
  });

  if (sessionStatus === 'loading' || isLoading) {
    return (
      <div style={{ padding: '2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ color: '#9a9ab5' }}>Loading templates...</div>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem 2.5rem', minHeight: '100vh', background: '#0a0a0f' }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600, color: '#f2f2ff', marginBottom: '0.5rem' }}>
            📋 Templates
          </h1>
          <p style={{ color: '#9a9ab5', fontSize: '0.875rem' }}>
            Browse and pin templates to create prophecies quickly
          </p>
        </div>

        {/* Filters */}
        <div
          style={{
            display: 'flex',
            gap: '1rem',
            marginBottom: '2rem',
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
        </div>

        {/* Templates Grid */}
        {filteredTemplates.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#9a9ab5' }}>
            {templates.length === 0
              ? 'No templates found. Try adjusting your filters.'
              : 'No templates match your search. Try a different query.'}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
              gap: '1.5rem',
            }}
          >
            {filteredTemplates.map((template) => (
              <div
                key={template.id}
                style={{
                  background: 'rgba(31, 41, 55, 0.95)',
                  border: template.isPinned
                    ? '1px solid rgba(0, 255, 65, 0.5)'
                    : '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '12px',
                  padding: '1.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  position: 'relative',
                }}
              >
                {/* Pin Button */}
                <button
                  onClick={() => handlePinToggle(template.templateId, template.isPinned)}
                  style={{
                    position: 'absolute',
                    top: '1rem',
                    right: '1rem',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '1.25rem',
                    color: template.isPinned ? '#00ff41' : '#9a9ab5',
                    padding: '0.25rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title={template.isPinned ? 'Unpin template' : 'Pin template'}
                >
                  {template.isPinned ? '📌' : '📍'}
                </button>

                {/* Template Icon & Name */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '2rem' }}>{template.icon}</span>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ color: '#f2f2ff', fontWeight: 600, margin: 0, fontSize: '1.1rem' }}>
                      {template.name}
                    </h3>
                    <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                      {template.category} {template.isPinned && '• Pinned'}
                    </div>
                  </div>
                </div>

                {/* Description */}
                <p style={{ color: '#9a9ab5', fontSize: '0.875rem', margin: 0, lineHeight: 1.5 }}>
                  {template.description}
                </p>

                {/* Viral Angle */}
                {template.viralAngle && (
                  <div
                    style={{
                      background: 'rgba(0, 255, 65, 0.1)',
                      border: '1px solid rgba(0, 255, 65, 0.3)',
                      borderRadius: '6px',
                      padding: '0.75rem',
                      color: '#00ff41',
                      fontSize: '0.875rem',
                      fontStyle: 'italic',
                    }}
                  >
                    {template.viralAngle}
                  </div>
                )}

                {/* Score Badge */}
                {template.evaluationScore !== null && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span
                      style={{
                        padding: '0.25rem 0.5rem',
                        borderRadius: '4px',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        color:
                          template.evaluationScore >= 80
                            ? '#22c55e'
                            : template.evaluationScore >= 70
                            ? '#84cc16'
                            : template.evaluationScore >= 50
                            ? '#eab308'
                            : '#ef4444',
                        background: `${
                          template.evaluationScore >= 80
                            ? '#22c55e'
                            : template.evaluationScore >= 70
                            ? '#84cc16'
                            : template.evaluationScore >= 50
                            ? '#eab308'
                            : '#ef4444'
                        }20`,
                      }}
                    >
                      Score: {template.evaluationScore}
                    </span>
                    {template.evaluationPassed && (
                      <span style={{ color: '#22c55e', fontSize: '0.75rem' }}>✓ Passed</span>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
                  <button
                    onClick={() => handleCreateFromTemplate(template.templateId)}
                    style={{
                      flex: 1,
                      padding: '0.75rem 1rem',
                      background: '#00ff41',
                      border: 'none',
                      borderRadius: '6px',
                      color: '#0a0a0f',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontSize: '0.875rem',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#00cc33';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = '#00ff41';
                    }}
                  >
                    Use Template
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
