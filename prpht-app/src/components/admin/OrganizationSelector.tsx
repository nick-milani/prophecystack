'use client';

import { useEffect, useState } from 'react';

interface Organization {
  id: string;
  name: string;
  slug: string;
}

interface OrganizationSelectorProps {
  selectedOrgId: string | null;
  onOrgChange: (orgId: string | null) => void;
}

export function OrganizationSelector({ selectedOrgId, onOrgChange }: OrganizationSelectorProps) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadOrganizations();
  }, []);

  const loadOrganizations = async () => {
    try {
      const response = await fetch('/api/organizations');
      if (!response.ok) {
        console.error('Failed to load organizations');
        return;
      }
      const data = await response.json();
      setOrganizations(data);
    } catch (error) {
      console.error('Error loading organizations:', error);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return null;
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        marginBottom: '1.5rem',
        padding: '0.75rem 1rem',
        background: 'rgba(0,255,65,0.05)',
        border: '1px solid rgba(0,255,65,0.2)',
        borderRadius: '8px',
      }}
    >
      <span style={{ color: '#9a9ab5', fontSize: '0.85rem', fontWeight: 500 }}>
        Filter by Organization:
      </span>
      <select
        value={selectedOrgId || 'all'}
        onChange={(e) => {
          const value = e.target.value === 'all' ? null : e.target.value;
          onOrgChange(value);
          // Store in localStorage
          if (value) {
            localStorage.setItem('admin_selected_org_id', value);
          } else {
            localStorage.removeItem('admin_selected_org_id');
          }
        }}
        style={{
          padding: '0.5rem 0.75rem',
          background: '#0a0a0f',
          border: '1px solid rgba(0,255,65,0.3)',
          borderRadius: '6px',
          color: '#f2f2ff',
          fontSize: '0.85rem',
          cursor: 'pointer',
          outline: 'none',
          minWidth: '200px',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.5)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
        }}
      >
        <option value="all">All Organizations</option>
        {organizations.map((org) => (
          <option key={org.id} value={org.id}>
            {org.name}
          </option>
        ))}
      </select>
      {selectedOrgId && (
        <span style={{ color: '#6b6b80', fontSize: '0.75rem' }}>
          Showing users from selected organization only
        </span>
      )}
    </div>
  );
}

