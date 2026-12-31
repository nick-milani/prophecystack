'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter, usePathname } from 'next/navigation';
import { useNavigationStore, useAgentStore } from '@/lib/store';
import { apiRequest } from '@/lib/api/client';
import { IntegrationDetail, AuthField } from '@/lib/types/integration';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { IntegrationUpdateAlert } from '@/components/molecules/IntegrationUpdateAlert';

export default function IntegrationDetailPage() {
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const integrationId = params.id as string;
  
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { setMode, setPendingMessage } = useAgentStore();
  
  const [integration, setIntegration] = useState<IntegrationDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRefreshingMetadata, setIsRefreshingMetadata] = useState(false);
  
  // Credential management
  const [showCredentialModal, setShowCredentialModal] = useState(false);
  const [selectedEnvironment, setSelectedEnvironment] = useState<{ id: string; name: string; slug: string } | null>(null);
  const [credentialInputs, setCredentialInputs] = useState<Record<string, string>>({});
  const [isSavingCredential, setIsSavingCredential] = useState(false);
  const [isTestingCredential, setIsTestingCredential] = useState(false);
  const [environments, setEnvironments] = useState<Array<{ id: string; slug: string; name: string; workspaceSlug?: string }>>([]);
  
  // Copy to workspace
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState<string>('');
  const [copyWithCredentials, setCopyWithCredentials] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [credentials, setCredentials] = useState<Array<{
    id: string;
    environmentId: string;
    environmentName: string;
    environmentSlug: string;
    status: string;
    maskedKey: string | null;
    lastVerifiedAt: string | null;
    lastTestResult: string | null;
  }>>([]);
  
  // Metadata editing
  const [showMetadataModal, setShowMetadataModal] = useState(false);
  const [metadataForm, setMetadataForm] = useState({
    displayName: '',
    description: '',
    baseUrl: '',
    apiVersion: '',
    docsUrl: '',
    dashboardUrl: '',
    supportUrl: '',
    rateLimits: '',
    capabilities: '',
    notes: '',
    // Test configuration
    testEndpoint: '',
    testMethod: 'GET',
    testAuthHeader: 'Bearer {{key}}',
    testSuccessPath: '',
    testErrorPath: '',
  });
  const [isSavingMetadata, setIsSavingMetadata] = useState(false);

  // Reusable function to load integration details
  const loadIntegration = async () => {
    try {
      const data = await apiRequest<IntegrationDetail>(`/api/integrations/${integrationId}`);
      setIntegration(data);
      setBreadcrumbs([
        { label: 'Integrations', href: '/integrations' },
        { label: data.name },
      ]);
      
      // Fetch environments filtered by this integration's workspace
      const envData = await apiRequest<Array<{ id: string; slug: string; name: string; workspaceSlug?: string }>>('/api/environments');
      const workspaceEnvs = envData.filter((env) => env.workspaceSlug === data.workspaceSlug);
      setEnvironments(workspaceEnvs);
      
      // Fetch all workspaces user has access to (for copy feature)
      const wsData = await apiRequest<Array<{ id: string; name: string; slug: string }>>('/api/workspaces');
      const otherWorkspaces = wsData.filter((ws) => ws.slug !== data.workspaceSlug);
      setWorkspaces(otherWorkspaces);
    } catch (error) {
      console.error('Failed to load integration:', error);
      toast.error('Failed to load integration');
    }
  };

  // Handle sync completion - refresh integration data
  const handleSynced = () => {
    loadIntegration();
    loadCredentials();
  };

  useEffect(() => {
    setCurrentView('integrations');
    loadIntegration()
      .finally(() => setIsLoading(false));
      
    // Fetch current credentials
    loadCredentials();
  }, [integrationId, setCurrentView, setBreadcrumbs, pathname]);
  
  const loadCredentials = async () => {
    try {
      const data = await apiRequest<{ credentials: typeof credentials }>(`/api/integrations/${integrationId}/credentials`);
      setCredentials(data.credentials);
    } catch (error) {
      console.error('Failed to load credentials:', error);
    }
  };
  
  // Get auth fields from metadata or use default
  const getAuthFields = (): AuthField[] => {
    if (integration?.metadata?.authFields && integration.metadata.authFields.length > 0) {
      return integration.metadata.authFields as AuthField[];
    }
    // Default: single API key field
    return [{
      key: 'api_key',
      label: 'API Key',
      type: 'password',
      required: true,
      placeholder: 'sk_live_... or sk_test_...',
    }];
  };

  const handleSaveCredential = async () => {
    const authFields = getAuthFields();
    const requiredFields = authFields.filter(f => f.required);
    
    // Check if we have existing credentials for this environment
    const existingCred = selectedEnvironment 
      ? credentials.some(c => c.environmentId === selectedEnvironment.id)
      : false;
    
    // For new credentials: require all required fields
    // For existing credentials: only require at least one field to be changed
    const hasAnyInput = Object.values(credentialInputs).some(v => v?.trim());
    const hasAllRequired = requiredFields.every(f => credentialInputs[f.key]?.trim());

    if (!selectedEnvironment) {
      toast.error('Please select an environment');
      return;
    }
    
    if (!existingCred && !hasAllRequired) {
      toast.error('Please fill in all required fields');
      return;
    }
    
    if (existingCred && !hasAnyInput) {
      toast.error('Enter at least one value to update');
      return;
    }

    setIsSavingCredential(true);
    try {
      // Only include fields that have values (for partial updates)
      const trimmedCredentials: Record<string, string> = {};
      for (const [key, value] of Object.entries(credentialInputs)) {
        if (value?.trim()) {
          trimmedCredentials[key] = value.trim();
        }
      }

      await apiRequest(`/api/integrations/${integrationId}/credentials`, {
        method: 'POST',
        body: JSON.stringify({
          environmentId: selectedEnvironment.id,
          credentials: trimmedCredentials,
        }),
      });

      // Credentials saved - now test them
      toast.success('Credentials saved. Testing connection...');
      
      const testResult = await apiRequest<{ success: boolean; error?: string; accountInfo?: any }>(
        `/api/integrations/${integrationId}/test`,
        {
          method: 'POST',
          body: JSON.stringify({ environmentId: selectedEnvironment.id }),
        }
      );

      if (testResult.success) {
        toast.success('Connection test passed! ✓');
        setShowCredentialModal(false);
        setCredentialInputs({});
        setSelectedEnvironment(null);
      } else {
        // Test failed - keep modal open so user can fix
        toast.error(`Connection test failed: ${testResult.error || 'Unknown error'}`, { duration: 6000 });
      }
      
      loadCredentials();
    } catch (error: any) {
      toast.error(error.message || 'Failed to save credentials');
    } finally {
      setIsSavingCredential(false);
    }
  };
  
  const handleTestCredential = async (envId: string) => {
    setIsTestingCredential(true);
    try {
      // Use the dedicated test endpoint which has OAuth refresh support
      const result = await apiRequest<{ success: boolean; error?: string; accountInfo?: any; hint?: string }>(
        `/api/integrations/${integrationId}/test`,
        {
          method: 'POST',
          body: JSON.stringify({ environmentId: envId }),
        }
      );

      if (result.success) {
        toast.success('Connection test passed!');
      } else if (result.hint) {
        // Provider doesn't have automated testing
        toast.error(result.error || 'Test not available', { duration: 5000 });
      } else {
        toast.error(result.error || 'Connection test failed');
      }
      loadCredentials();
    } catch (error: any) {
      toast.error(error.message || 'Test failed');
    } finally {
      setIsTestingCredential(false);
    }
  };
  
  const openCredentialModal = (env?: { id: string; name: string; slug: string }) => {
    if (env) {
      setSelectedEnvironment(env);
      // Check if credentials already exist for this environment
      const existingCred = credentials.find(c => c.environmentId === env.id);
      if (existingCred) {
        // Pre-fill with masked placeholder values to indicate credentials exist
        const maskedInputs: Record<string, string> = {};
        getAuthFields().forEach(field => {
          maskedInputs[field.key] = ''; // Empty but will show placeholder
        });
        setCredentialInputs(maskedInputs);
      } else {
        setCredentialInputs({});
      }
    } else {
      setCredentialInputs({});
    }
    setShowCredentialModal(true);
  };
  
  // Check if credentials exist for selected environment
  const hasExistingCredentials = selectedEnvironment
    ? credentials.some(c => c.environmentId === selectedEnvironment.id)
    : false;

  // Check if this is an OAuth provider
  // We determine this by:
  // 1. connectionMethod === 'oauth' on the integration record
  // 2. Presence of oauthConfig in metadata (set by agent when creating integration)
  // This allows each integration to define its own auth method rather than hardcoding
  const isOAuthProvider = integration && (
    integration.connectionMethod === 'oauth' ||
    (integration.metadata as any)?.oauthConfig
  );

  // Start OAuth flow (generic - works for any OAuth provider)
  const handleOAuthConnect = (envId: string) => {
    if (!integration) return;
    // Use the generic OAuth route
    const oauthUrl = `/api/auth/oauth?integrationId=${integration.id}&environmentId=${envId}`;
    window.location.href = oauthUrl;
  };

  // Handle OAuth callback messages (from URL params)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const email = params.get('email');
    const error = params.get('error');

    if (connected === 'true') {
      toast.success(`Connected successfully${email ? ` as ${email}` : ''}!`);
      // Clean up URL
      window.history.replaceState({}, '', `/integrations/${integrationId}`);
      loadCredentials();
    } else if (error) {
      const errorMessages: Record<string, string> = {
        unauthorized: 'Please sign in to connect integrations',
        missing_params: 'Missing required parameters',
        integration_not_found: 'Integration not found',
        oauth_not_configured: 'OAuth not configured for this integration',
        credentials_not_configured: 'OAuth credentials not configured in environment variables. Check your GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables.',
        oauth_initiation_failed: 'Failed to start OAuth flow. Please try again.',
        oauth_denied: 'OAuth access was denied',
        token_exchange_failed: 'Failed to get access tokens',
        no_refresh_token: 'No refresh token received. Try revoking app access and reconnecting.',
        callback_failed: 'OAuth callback failed',
      };
      
      // Handle redirect_uri_mismatch specially
      let errorMsg = errorMessages[error] || `OAuth error: ${error}`;
      if (error.includes('redirect_uri_mismatch') || error.toLowerCase().includes('redirect')) {
        errorMsg = `Redirect URI mismatch. Check your Google Cloud Console has exactly: ${window.location.origin}/api/auth/oauth/callback`;
      }
      
      toast.error(errorMsg, { duration: 8000 });
      window.history.replaceState({}, '', `/integrations/${integrationId}`);
    }
  }, [integrationId]);

  const handleCopyToWorkspace = async () => {
    if (!selectedWorkspace) {
      toast.error('Please select a workspace');
      return;
    }
    
    setIsCopying(true);
    try {
      const result = await apiRequest<{ success: boolean; message: string; integrationId: string }>(
        `/api/integrations/${integrationId}/copy`,
        {
          method: 'POST',
          body: JSON.stringify({
            targetWorkspaceId: selectedWorkspace,
            copyCredentials: copyWithCredentials,
          }),
        }
      );
      toast.success(result.message);
      setShowCopyModal(false);
      setSelectedWorkspace('');
      setCopyWithCredentials(false);
    } catch (error: any) {
      toast.error(error.message || 'Failed to copy integration');
    } finally {
      setIsCopying(false);
    }
  };

  const handleDelete = async () => {
    if (!integration) return;
    setIsDeleting(true);

    try {
      await apiRequest(`/api/integrations/${integrationId}`, { method: 'DELETE' });
      toast.success('Integration removed');
      router.push('/integrations');
    } catch (error: any) {
      toast.error(error.message || 'Failed to remove');
      setShowDeleteConfirm(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRefreshMetadata = async () => {
    if (!integration) return;
    setIsRefreshingMetadata(true);

    try {
      const result = await apiRequest<{ success: boolean; message: string; authFields?: any[] }>(
        `/api/integrations/${integrationId}/refresh`,
        { method: 'POST' }
      );
      if (result.success) {
        toast.success(result.message);
        // Reload integration to get updated metadata
        loadIntegration();
      } else {
        toast.error('Failed to refresh metadata');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to refresh metadata');
    } finally {
      setIsRefreshingMetadata(false);
    }
  };

  const handleManageCredentials = (env?: string) => {
    setMode('agent');
    const message = env
      ? `I need to update my ${integration?.name} credentials for the ${env} environment`
      : `I want to manage credentials for my ${integration?.name} integration`;
    setPendingMessage(message);
  };
  
  const openMetadataModal = () => {
    if (integration) {
      const testConfig = integration.metadata?.testConfig;
      setMetadataForm({
        displayName: integration.name || '',
        description: integration.description || '',
        baseUrl: integration.baseUrl || '',
        apiVersion: integration.apiVersion || '',
        docsUrl: integration.docsUrl || '',
        dashboardUrl: integration.dashboardUrl || '',
        supportUrl: integration.supportUrl || '',
        rateLimits: integration.rateLimits || '',
        capabilities: integration.capabilities?.join(', ') || '',
        notes: integration.notes || '',
        // Test configuration
        testEndpoint: testConfig?.endpoint || '',
        testMethod: testConfig?.method || 'GET',
        testAuthHeader: testConfig?.authHeader || 'Bearer {{key}}',
        testSuccessPath: testConfig?.successPath || '',
        testErrorPath: testConfig?.errorPath || '',
      });
    }
    setShowMetadataModal(true);
  };
  
  const handleSaveMetadata = async () => {
    setIsSavingMetadata(true);
    try {
      // Build test config if endpoint is provided
      const testConfig = metadataForm.testEndpoint ? {
        endpoint: metadataForm.testEndpoint,
        method: metadataForm.testMethod || 'GET',
        authHeader: metadataForm.testAuthHeader || undefined,
        successPath: metadataForm.testSuccessPath || undefined,
        errorPath: metadataForm.testErrorPath || undefined,
      } : undefined;

      await apiRequest(`/api/integrations/${integrationId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          // Basic info
          displayName: metadataForm.displayName || undefined,
          description: metadataForm.description || undefined,
          // Metadata
          metadata: {
            baseUrl: metadataForm.baseUrl || undefined,
            apiVersion: metadataForm.apiVersion || undefined,
            docsUrl: metadataForm.docsUrl || undefined,
            dashboardUrl: metadataForm.dashboardUrl || undefined,
            supportUrl: metadataForm.supportUrl || undefined,
            rateLimits: metadataForm.rateLimits || undefined,
            capabilities: metadataForm.capabilities 
              ? metadataForm.capabilities.split(',').map(c => c.trim()).filter(Boolean)
              : undefined,
            notes: metadataForm.notes || undefined,
            testConfig,
          },
        }),
      });
      
      // Refresh integration data
      const updated = await apiRequest<IntegrationDetail>(`/api/integrations/${integrationId}`);
      setIntegration(updated);
      
      // Update breadcrumbs if name changed
      setBreadcrumbs([
        { label: 'Integrations', href: '/integrations' },
        { label: updated.name },
      ]);
      
      toast.success('Integration details updated');
      setShowMetadataModal(false);
    } catch (error: any) {
      toast.error(error.message || 'Failed to update');
    } finally {
      setIsSavingMetadata(false);
    }
  };
  
  const handleAIDiscover = () => {
    setMode('agent');
    setPendingMessage(
      `Please populate the metadata for my ${integration?.name} (${integration?.provider}) integration including: base URL, API docs URL, dashboard URL, capabilities, rate limits, AND most importantly the test_config (endpoint, auth_header) so I can validate credentials. Use your knowledge of the ${integration?.provider} API.`
    );
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'connected': return { bg: 'rgba(0,247,160,0.15)', color: '#00f7a0', border: 'rgba(0,247,160,0.3)' };
      case 'active': return { bg: 'rgba(0,247,160,0.15)', color: '#00f7a0', border: 'rgba(0,247,160,0.3)' };
      case 'expired': return { bg: 'rgba(255,186,10,0.15)', color: '#ffba0a', border: 'rgba(255,186,10,0.3)' };
      case 'untested': return { bg: 'rgba(255,186,10,0.15)', color: '#ffba0a', border: 'rgba(255,186,10,0.3)' };
      case 'error': return { bg: 'rgba(255,68,68,0.15)', color: '#ff4444', border: 'rgba(255,68,68,0.3)' };
      case 'invalid': return { bg: 'rgba(255,68,68,0.15)', color: '#ff4444', border: 'rgba(255,68,68,0.3)' };
      default: return { bg: 'rgba(255,255,255,0.05)', color: '#9a9ab5', border: 'rgba(255,255,255,0.1)' };
    }
  };

  if (isLoading) {
    return (
      <div style={{ height: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  if (!integration) {
    return (
      <div style={{ height: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#9a9ab5' }}>Integration not found</div>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: '2rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
          <button
            onClick={() => router.push('/integrations')}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#9a9ab5',
              cursor: 'pointer',
              fontSize: '1.5rem',
              padding: '0.25rem',
              marginTop: '0.25rem',
            }}
          >
            ←
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '12px',
                background: 'rgba(0,255,65,0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '2rem',
              }}
            >
              {integration.icon}
            </div>
            <div>
              <h1 style={{ fontSize: '1.8rem', fontWeight: 600, color: '#f2f2ff', margin: 0 }}>
                {integration.name}
              </h1>
              <p style={{ color: '#9a9ab5', margin: '0.25rem 0 0 0', fontSize: '0.95rem' }}>
                {integration.provider} · {integration.workspaceName}
              </p>
            </div>
          </div>
        </div>
        
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          {workspaces.length > 0 && (
            <button
              onClick={() => setShowCopyModal(true)}
              style={{
                padding: '0.6rem 1rem',
                background: 'transparent',
                border: '1px solid rgba(0,255,65,0.3)',
                borderRadius: '8px',
                color: '#00ff41',
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              Copy to Workspace
            </button>
          )}
          <button
            onClick={handleRefreshMetadata}
            disabled={isRefreshingMetadata}
            style={{
              padding: '0.6rem 1rem',
              background: 'transparent',
              border: '1px solid rgba(0,247,160,0.3)',
              borderRadius: '8px',
              color: '#00f7a0',
              fontSize: '0.85rem',
              cursor: isRefreshingMetadata ? 'not-allowed' : 'pointer',
              opacity: isRefreshingMetadata ? 0.6 : 1,
            }}
          >
            {isRefreshingMetadata ? 'Refreshing...' : '🔄 Refresh Metadata'}
          </button>
          <button
            onClick={() => setShowDeleteConfirm(true)}
            style={{
              padding: '0.6rem 1rem',
              background: 'transparent',
              border: '1px solid rgba(255,68,68,0.3)',
              borderRadius: '8px',
              color: '#ff4444',
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            Remove Integration
          </button>
        </div>
      </div>

      {/* Quick Links */}
      <div
        style={{
          display: 'flex',
          gap: '0.75rem',
          marginBottom: '2rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        {integration.docsUrl && (
          <a
            href={integration.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.5rem 1rem',
              background: 'rgba(0,255,65,0.1)',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '8px',
              color: '#00ff41',
              fontSize: '0.85rem',
              textDecoration: 'none',
            }}
          >
            📚 API Documentation
          </a>
        )}
        {integration.dashboardUrl && (
          <a
            href={integration.dashboardUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.5rem 1rem',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: '8px',
              color: '#f2f2ff',
              fontSize: '0.85rem',
              textDecoration: 'none',
            }}
          >
            🔗 Open Dashboard
          </a>
        )}
        {integration.supportUrl && (
          <a
            href={integration.supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.5rem 1rem',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: '8px',
              color: '#f2f2ff',
              fontSize: '0.85rem',
              textDecoration: 'none',
            }}
          >
            💬 Support
          </a>
        )}
        
        {/* Edit & AI Discover buttons */}
        <button
          onClick={openMetadataModal}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.5rem 1rem',
            background: 'transparent',
            border: '1px solid rgba(255,255,255,0.15)',
            borderRadius: '8px',
            color: '#9a9ab5',
            fontSize: '0.85rem',
            cursor: 'pointer',
          }}
        >
          ✏️ Edit Details
        </button>
        <button
          onClick={handleAIDiscover}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.5rem 1rem',
            background: 'rgba(139,92,246,0.1)',
            border: '1px solid rgba(139,92,246,0.3)',
            borderRadius: '8px',
            color: '#a78bfa',
            fontSize: '0.85rem',
            cursor: 'pointer',
          }}
        >
          ✨ AI Discover
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {/* Credentials Section */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 style={{ color: '#f2f2ff', fontSize: '1.1rem', fontWeight: 600, margin: 0 }}>
              Credentials by Environment
            </h2>
            {/* Only show Add button if there are environments without credentials */}
            {environments.some((env) => !credentials.some((c) => c.environmentId === env.id)) && (
              <button
                onClick={() => openCredentialModal()}
                style={{
                  padding: '0.4rem 0.75rem',
                  background: 'transparent',
                  border: '1px solid rgba(0,255,65,0.5)',
                  borderRadius: '6px',
                  color: '#00ff41',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                + Add
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {environments.map((env) => {
              const cred = credentials.find((c) => c.environmentId === env.id);
              const status = cred?.status || 'not_configured';
              const colors = getStatusColor(status === 'active' ? 'connected' : status);
              
              return (
                <div
                  key={env.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem 1rem',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: '8px',
                    borderLeft: `3px solid ${colors.color}`,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <span style={{ color: '#f2f2ff', fontWeight: 500 }}>{env.name}</span>
                      <span
                        style={{
                          padding: '0.15rem 0.5rem',
                          borderRadius: '4px',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          background: colors.bg,
                          color: colors.color,
                          border: `1px solid ${colors.border}`,
                          textTransform: 'capitalize',
                        }}
                      >
                        {status === 'active' ? 'connected' : status.replace('_', ' ')}
                      </span>
                    </div>
                    {cred?.maskedKey && (
                      <code style={{ color: '#6b6b80', fontSize: '0.75rem', marginTop: '0.25rem', display: 'block' }}>
                        {cred.maskedKey}
                      </code>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    {cred && (
                      <button
                        onClick={() => handleTestCredential(env.id)}
                        disabled={isTestingCredential}
                        style={{
                          padding: '0.35rem 0.6rem',
                          background: 'rgba(0,255,65,0.1)',
                          border: '1px solid rgba(0,255,65,0.3)',
                          borderRadius: '4px',
                          color: '#00ff41',
                          fontSize: '0.75rem',
                          cursor: isTestingCredential ? 'not-allowed' : 'pointer',
                          opacity: isTestingCredential ? 0.6 : 1,
                        }}
                      >
                        Test
                      </button>
                    )}
                    {isOAuthProvider && !cred ? (
                      <button
                        onClick={() => handleOAuthConnect(env.id)}
                        style={{
                          padding: '0.35rem 0.6rem',
                          background: 'linear-gradient(135deg, #4285f4, #34a853)',
                          border: 'none',
                          borderRadius: '4px',
                          color: '#fff',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                        </svg>
                        Connect
                      </button>
                    ) : (
                      <button
                        onClick={() => isOAuthProvider ? handleOAuthConnect(env.id) : openCredentialModal(env)}
                        style={{
                          padding: '0.35rem 0.6rem',
                          background: 'transparent',
                          border: '1px solid rgba(255,255,255,0.15)',
                          borderRadius: '4px',
                          color: '#9a9ab5',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                        }}
                      >
                        {cred ? (isOAuthProvider ? 'Reconnect' : 'Update') : 'Configure'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {environments.length === 0 && (
              <div style={{ color: '#6b6b80', fontSize: '0.85rem', textAlign: 'center', padding: '1rem' }}>
                No environments configured. Create environments first.
              </div>
            )}
          </div>
        </div>

        {/* API Info Section */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ color: '#f2f2ff', fontSize: '1.1rem', fontWeight: 600, margin: '0 0 1rem 0' }}>
            API Information
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Base URL</span>
              {integration.baseUrl ? (
                <code style={{ color: '#00ff41', fontSize: '0.85rem' }}>{integration.baseUrl}</code>
              ) : (
                <span style={{ color: '#6b6b80', fontSize: '0.85rem', fontStyle: 'italic' }}>Not set</span>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>API Version</span>
              {integration.apiVersion ? (
                <span style={{ color: '#f2f2ff', fontSize: '0.85rem' }}>{integration.apiVersion}</span>
              ) : (
                <span style={{ color: '#6b6b80', fontSize: '0.85rem', fontStyle: 'italic' }}>Not set</span>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Auth Method</span>
              <span style={{ color: '#f2f2ff', fontSize: '0.85rem', textTransform: 'capitalize' }}>
                {integration.authMethod?.replace('-', ' ') || 'API Key'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Rate Limits</span>
              {integration.rateLimits ? (
                <span style={{ color: '#f2f2ff', fontSize: '0.85rem' }}>{integration.rateLimits}</span>
              ) : (
                <span style={{ color: '#6b6b80', fontSize: '0.85rem', fontStyle: 'italic' }}>Not set</span>
              )}
            </div>
          </div>
          
          {/* Test Config Status */}
          <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
            <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Credential Testing</span>
            {integration.metadata?.testConfig?.endpoint ? (
              <span style={{ color: '#00f7a0', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#00f7a0' }} />
                Configured
              </span>
            ) : (
              <span style={{ color: '#ffba0a', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ffba0a' }} />
                Not configured
              </span>
            )}
          </div>
          
          {!integration.baseUrl && !integration.apiVersion && !integration.rateLimits && !integration.metadata?.testConfig && (
            <div style={{ marginTop: '1rem', padding: '0.75rem', background: 'rgba(139,92,246,0.1)', borderRadius: '8px', border: '1px solid rgba(139,92,246,0.2)' }}>
              <p style={{ color: '#a78bfa', fontSize: '0.8rem', margin: 0 }}>
                💡 Click &quot;AI Discover&quot; above to automatically populate API details and test configuration, or &quot;Edit Details&quot; to add them manually.
              </p>
            </div>
          )}
        </div>

        {/* Capabilities Section */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ color: '#f2f2ff', fontSize: '1.1rem', fontWeight: 600, margin: '0 0 1rem 0' }}>
            Capabilities
          </h2>
          {integration.capabilities && integration.capabilities.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {integration.capabilities.map((cap, i) => (
                <span
                  key={i}
                  style={{
                    padding: '0.4rem 0.75rem',
                    background: 'rgba(0,255,65,0.1)',
                    border: '1px solid rgba(0,255,65,0.2)',
                    borderRadius: '6px',
                    color: '#00ff41',
                    fontSize: '0.8rem',
                  }}
                >
                  {cap}
                </span>
              ))}
            </div>
          ) : (
            <p style={{ color: '#6b6b80', fontSize: '0.85rem', margin: 0, fontStyle: 'italic' }}>
              No capabilities defined yet. Use &quot;Edit Details&quot; or &quot;AI Discover&quot; to add them.
            </p>
          )}
        </div>

        {/* Usage Section */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ color: '#f2f2ff', fontSize: '1.1rem', fontWeight: 600, margin: '0 0 1rem 0' }}>
            Usage
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Prophecies using this</span>
              <span style={{ color: '#f2f2ff', fontSize: '0.85rem' }}>
                {integration.usageStats?.propheciesUsing || 0}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Last tested</span>
              <span style={{ color: '#f2f2ff', fontSize: '0.85rem' }}>
                {integration.usageStats?.lastUsed 
                  ? format(new Date(integration.usageStats.lastUsed), 'MMM dd, HH:mm')
                  : 'Never'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Connected</span>
              <span style={{ color: '#f2f2ff', fontSize: '0.85rem' }}>
                {integration.createdAt 
                  ? format(new Date(integration.createdAt), 'MMM dd, yyyy')
                  : 'Unknown'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* AI Notes */}
      {integration.notes && (
        <div
          style={{
            marginTop: '1.5rem',
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(0,255,65,0.2)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ color: '#00ff41', fontSize: '1.1rem', fontWeight: 600, margin: '0 0 1rem 0' }}>
            🤖 AI Notes
          </h2>
          <p style={{ color: '#9a9ab5', fontSize: '0.9rem', lineHeight: 1.6, margin: 0 }}>
            {integration.notes}
          </p>
        </div>
      )}

      {/* Credential Modal */}
      {showCredentialModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowCredentialModal(false)}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '12px',
              padding: '2rem',
              maxWidth: '500px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 0.5rem 0' }}>
              {selectedEnvironment 
                ? (hasExistingCredentials 
                    ? `Update ${selectedEnvironment.name} Credentials` 
                    : `Configure ${selectedEnvironment.name} Credentials`)
                : 'Add Credentials'}
            </h3>
            <p style={{ color: '#9a9ab5', margin: '0 0 1.5rem 0', fontSize: '0.9rem' }}>
              {hasExistingCredentials 
                ? `Update your ${integration?.provider} credentials for this environment. Leave fields empty to keep existing values.`
                : `Enter your ${integration?.provider} API key for this environment. The key will be encrypted and stored securely.`
              }
            </p>
            
            {!selectedEnvironment && (
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  Environment
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    const env = environments.find((en) => en.id === e.target.value);
                    setSelectedEnvironment(env || null);
                  }}
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '8px',
                    color: '#f2f2ff',
                    fontSize: '0.9rem',
                  }}
                >
                  <option value="">Select environment...</option>
                  {/* Only show environments that don't have credentials yet */}
                  {environments
                    .filter((env) => !credentials.some((c) => c.environmentId === env.id))
                    .map((env) => (
                      <option key={env.id} value={env.id}>{env.name}</option>
                    ))}
                </select>
              </div>
            )}
            
            {/* Existing credentials indicator */}
            {hasExistingCredentials && (
              <div style={{
                marginBottom: '1rem',
                padding: '0.75rem',
                background: 'rgba(0,247,160,0.1)',
                border: '1px solid rgba(0,247,160,0.3)',
                borderRadius: '8px',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#00f7a0', fontSize: '0.85rem' }}>
                  <span>🔐</span>
                  <span>Credentials already saved for this environment</span>
                </div>
                <p style={{ color: '#9a9ab5', fontSize: '0.75rem', margin: '0.5rem 0 0 1.5rem' }}>
                  Enter new values below to replace them, or leave empty to keep existing.
                </p>
              </div>
            )}
            
            {/* Dynamic credential fields */}
            {getAuthFields().map((field, fieldIndex) => {
              const existingCred = selectedEnvironment 
                ? credentials.find(c => c.environmentId === selectedEnvironment.id) 
                : null;
              const hasSavedValue = existingCred && hasExistingCredentials;
              const maskedPlaceholder = hasSavedValue 
                ? '••••••••••••••••••••••••••••••••' 
                : (field.placeholder || '');
              
              return (
                <div key={`${field.key}-${fieldIndex}`} style={{ marginBottom: '1rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                    <span>{field.label}</span>
                    {field.required && !hasSavedValue && <span style={{ color: '#ff4444' }}>*</span>}
                    {hasSavedValue && (
                      <span style={{ 
                        fontSize: '0.7rem', 
                        background: 'rgba(0,247,160,0.15)', 
                        color: '#00f7a0',
                        padding: '0.15rem 0.4rem',
                        borderRadius: '4px',
                      }}>
                        saved
                      </span>
                    )}
                  </label>
                  <input
                    type={field.type}
                    value={credentialInputs[field.key] || ''}
                    onChange={(e) => setCredentialInputs({ ...credentialInputs, [field.key]: e.target.value })}
                    placeholder={maskedPlaceholder}
                    style={{
                      width: '100%',
                      padding: '0.75rem',
                      background: hasSavedValue ? 'rgba(0,247,160,0.05)' : '#1f2937',
                      border: hasSavedValue ? '1px solid rgba(0,247,160,0.2)' : '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '8px',
                      color: '#f2f2ff',
                      fontSize: '0.9rem',
                      fontFamily: 'monospace',
                    }}
                  />
                  {field.description && (
                    <p style={{ color: '#6b6b80', fontSize: '0.75rem', marginTop: '0.25rem' }}>{field.description}</p>
                  )}
                </div>
              );
            })}
            <p style={{ color: '#6b6b80', fontSize: '0.75rem', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
              🔒 Encrypted with AES-256-GCM. Never stored in plain text.
            </p>
            
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setShowCredentialModal(false);
                  setCredentialInputs({});
                  setSelectedEnvironment(null);
                }}
                style={{
                  padding: '0.6rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveCredential}
                disabled={
                  isSavingCredential ||
                  !selectedEnvironment ||
                  // For new credentials: all required fields must have values
                  // For existing credentials: at least one field must have a new value
                  (!hasExistingCredentials && !getAuthFields().filter(f => f.required).every(f => credentialInputs[f.key]?.trim())) ||
                  (hasExistingCredentials && !Object.values(credentialInputs).some(v => v?.trim()))
                }
                style={{
                  padding: '0.6rem 1.5rem',
                  background: '#00ff41',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#050505',
                  fontWeight: 600,
                  cursor: isSavingCredential ? 'not-allowed' : 'pointer',
                  opacity: (
                    isSavingCredential ||
                    !selectedEnvironment ||
                    (!hasExistingCredentials && !getAuthFields().filter(f => f.required).every(f => credentialInputs[f.key]?.trim())) ||
                    (hasExistingCredentials && !Object.values(credentialInputs).some(v => v?.trim()))
                  ) ? 0.6 : 1,
                }}
              >
                {isSavingCredential ? 'Saving...' : (hasExistingCredentials ? 'Update Credentials' : 'Save Credentials')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowDeleteConfirm(false)}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(255,68,68,0.3)',
              borderRadius: '12px',
              padding: '2rem',
              maxWidth: '400px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 1rem 0' }}>Remove Integration?</h3>
            <p style={{ color: '#9a9ab5', margin: '0 0 1.5rem 0', fontSize: '0.9rem' }}>
              This will remove the {integration.name} integration and all its credentials.
              Prophecies using this integration will fail until reconfigured.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                style={{
                  padding: '0.6rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={isDeleting}
                style={{
                  padding: '0.6rem 1rem',
                  background: '#ff4444',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  opacity: isDeleting ? 0.7 : 1,
                }}
              >
                {isDeleting ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {showMetadataModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            overflow: 'auto',
            padding: '2rem',
          }}
          onClick={() => setShowMetadataModal(false)}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '12px',
              padding: '2rem',
              maxWidth: '600px',
              width: '100%',
              maxHeight: '90vh',
              overflow: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 0.5rem 0' }}>
              Edit Integration Details
            </h3>
            <p style={{ color: '#9a9ab5', margin: '0 0 1.5rem 0', fontSize: '0.9rem' }}>
              Rename this integration and add API documentation links and technical details.
            </p>
            
            {/* Name & Description */}
            {/* Update Alert */}
        <IntegrationUpdateAlert integrationId={integrationId} onSynced={handleSynced} />
        
        <div style={{ marginBottom: '1.5rem', paddingBottom: '1.5rem', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  Display Name
                </label>
                <input
                  type="text"
                  value={metadataForm.displayName}
                  onChange={(e) => setMetadataForm({ ...metadataForm, displayName: e.target.value })}
                  placeholder="My Stripe Integration"
                  style={{
                    width: '100%',
                    padding: '0.6rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#f2f2ff',
                    fontSize: '0.9rem',
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  Description
                </label>
                <textarea
                  value={metadataForm.description}
                  onChange={(e) => setMetadataForm({ ...metadataForm, description: e.target.value })}
                  placeholder="What is this integration used for?"
                  rows={2}
                  style={{
                    width: '100%',
                    padding: '0.6rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#f2f2ff',
                    fontSize: '0.85rem',
                    resize: 'vertical',
                  }}
                />
              </div>
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  Base URL
                </label>
                <input
                  type="text"
                  value={metadataForm.baseUrl}
                  onChange={(e) => setMetadataForm({ ...metadataForm, baseUrl: e.target.value })}
                  placeholder="https://api.example.com/v1"
                  style={{
                    width: '100%',
                    padding: '0.6rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#f2f2ff',
                    fontSize: '0.85rem',
                    fontFamily: 'monospace',
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  API Version
                </label>
                <input
                  type="text"
                  value={metadataForm.apiVersion}
                  onChange={(e) => setMetadataForm({ ...metadataForm, apiVersion: e.target.value })}
                  placeholder="v1, 2023-10-16, etc."
                  style={{
                    width: '100%',
                    padding: '0.6rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#f2f2ff',
                    fontSize: '0.85rem',
                  }}
                />
              </div>
            </div>
            
            <div style={{ marginTop: '1rem' }}>
              <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                Documentation URL
              </label>
              <input
                type="url"
                value={metadataForm.docsUrl}
                onChange={(e) => setMetadataForm({ ...metadataForm, docsUrl: e.target.value })}
                placeholder="https://docs.example.com/api"
                style={{
                  width: '100%',
                  padding: '0.6rem',
                  background: '#1f2937',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '6px',
                  color: '#f2f2ff',
                  fontSize: '0.85rem',
                }}
              />
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
              <div>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  Dashboard URL
                </label>
                <input
                  type="url"
                  value={metadataForm.dashboardUrl}
                  onChange={(e) => setMetadataForm({ ...metadataForm, dashboardUrl: e.target.value })}
                  placeholder="https://dashboard.example.com"
                  style={{
                    width: '100%',
                    padding: '0.6rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#f2f2ff',
                    fontSize: '0.85rem',
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  Support URL
                </label>
                <input
                  type="url"
                  value={metadataForm.supportUrl}
                  onChange={(e) => setMetadataForm({ ...metadataForm, supportUrl: e.target.value })}
                  placeholder="https://support.example.com"
                  style={{
                    width: '100%',
                    padding: '0.6rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#f2f2ff',
                    fontSize: '0.85rem',
                  }}
                />
              </div>
            </div>
            
            <div style={{ marginTop: '1rem' }}>
              <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                Rate Limits
              </label>
              <input
                type="text"
                value={metadataForm.rateLimits}
                onChange={(e) => setMetadataForm({ ...metadataForm, rateLimits: e.target.value })}
                placeholder="100 requests/min, 1000/hour, etc."
                style={{
                  width: '100%',
                  padding: '0.6rem',
                  background: '#1f2937',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '6px',
                  color: '#f2f2ff',
                  fontSize: '0.85rem',
                }}
              />
            </div>
            
            <div style={{ marginTop: '1rem' }}>
              <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                Capabilities <span style={{ color: '#6b6b80' }}>(comma-separated)</span>
              </label>
              <input
                type="text"
                value={metadataForm.capabilities}
                onChange={(e) => setMetadataForm({ ...metadataForm, capabilities: e.target.value })}
                placeholder="Payments, Subscriptions, Invoicing, ..."
                style={{
                  width: '100%',
                  padding: '0.6rem',
                  background: '#1f2937',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '6px',
                  color: '#f2f2ff',
                  fontSize: '0.85rem',
                }}
              />
            </div>
            
            <div style={{ marginTop: '1rem' }}>
              <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                Notes
              </label>
              <textarea
                value={metadataForm.notes}
                onChange={(e) => setMetadataForm({ ...metadataForm, notes: e.target.value })}
                placeholder="Any additional notes about this integration..."
                rows={3}
                style={{
                  width: '100%',
                  padding: '0.6rem',
                  background: '#1f2937',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '6px',
                  color: '#f2f2ff',
                  fontSize: '0.85rem',
                  resize: 'vertical',
                }}
              />
            </div>
            
            {/* Test Configuration Section */}
            <div style={{ marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
              <h4 style={{ color: '#f2f2ff', margin: '0 0 0.5rem 0', fontSize: '0.95rem' }}>
                Credential Test Configuration
              </h4>
              <p style={{ color: '#6b6b80', fontSize: '0.8rem', margin: '0 0 1rem 0' }}>
                Configure how to validate API credentials. Use <code style={{ color: '#00ff41' }}>{'{{key}}'}</code> as a placeholder for the API key.
              </p>
              
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                  Test Endpoint <span style={{ color: '#ff6b6b' }}>*</span>
                </label>
                <input
                  type="url"
                  value={metadataForm.testEndpoint}
                  onChange={(e) => setMetadataForm({ ...metadataForm, testEndpoint: e.target.value })}
                  placeholder="https://api.example.com/v1/me"
                  style={{
                    width: '100%',
                    padding: '0.6rem',
                    background: '#1f2937',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#f2f2ff',
                    fontSize: '0.85rem',
                    fontFamily: 'monospace',
                  }}
                />
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem', marginBottom: '1rem' }}>
                <div>
                  <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                    Method
                  </label>
                  <select
                    value={metadataForm.testMethod}
                    onChange={(e) => setMetadataForm({ ...metadataForm, testMethod: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '0.6rem',
                      background: '#1f2937',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '6px',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                    }}
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="HEAD">HEAD</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                    Auth Header
                  </label>
                  <input
                    type="text"
                    value={metadataForm.testAuthHeader}
                    onChange={(e) => setMetadataForm({ ...metadataForm, testAuthHeader: e.target.value })}
                    placeholder="Bearer {{key}}"
                    style={{
                      width: '100%',
                      padding: '0.6rem',
                      background: '#1f2937',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '6px',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                      fontFamily: 'monospace',
                    }}
                  />
                </div>
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                    Success Path <span style={{ color: '#6b6b80' }}>(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={metadataForm.testSuccessPath}
                    onChange={(e) => setMetadataForm({ ...metadataForm, testSuccessPath: e.target.value })}
                    placeholder="ok (for Slack-style responses)"
                    style={{
                      width: '100%',
                      padding: '0.6rem',
                      background: '#1f2937',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '6px',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                      fontFamily: 'monospace',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                    Error Path <span style={{ color: '#6b6b80' }}>(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={metadataForm.testErrorPath}
                    onChange={(e) => setMetadataForm({ ...metadataForm, testErrorPath: e.target.value })}
                    placeholder="error.message"
                    style={{
                      width: '100%',
                      padding: '0.6rem',
                      background: '#1f2937',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '6px',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                      fontFamily: 'monospace',
                    }}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button
                onClick={() => setShowMetadataModal(false)}
                style={{
                  padding: '0.6rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveMetadata}
                disabled={isSavingMetadata}
                style={{
                  padding: '0.6rem 1.5rem',
                  background: '#00ff41',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#050505',
                  fontWeight: 600,
                  cursor: isSavingMetadata ? 'not-allowed' : 'pointer',
                  opacity: isSavingMetadata ? 0.6 : 1,
                }}
              >
                {isSavingMetadata ? 'Saving...' : 'Save Details'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Copy to Workspace Modal */}
      {showCopyModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowCopyModal(false)}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '12px',
              padding: '2rem',
              maxWidth: '450px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 0.5rem 0' }}>
              Copy {integration.name} to Another Workspace
            </h3>
            <p style={{ color: '#9a9ab5', margin: '0 0 1.5rem 0', fontSize: '0.9rem' }}>
              This will create a copy of this integration in the selected workspace.
            </p>
            
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                Target Workspace
              </label>
              <select
                value={selectedWorkspace}
                onChange={(e) => setSelectedWorkspace(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  background: '#1f2937',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  fontSize: '0.9rem',
                }}
              >
                <option value="">Select workspace...</option>
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>{ws.name}</option>
                ))}
              </select>
            </div>
            
            <div style={{ marginBottom: '1.5rem' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  cursor: 'pointer',
                  color: '#f2f2ff',
                  fontSize: '0.9rem',
                }}
              >
                <input
                  type="checkbox"
                  checked={copyWithCredentials}
                  onChange={(e) => setCopyWithCredentials(e.target.checked)}
                  style={{
                    width: '18px',
                    height: '18px',
                    accentColor: '#00ff41',
                  }}
                />
                Also copy credentials
              </label>
              <p style={{ color: '#6b6b80', fontSize: '0.75rem', marginTop: '0.5rem', marginLeft: '1.75rem' }}>
                Copies credentials for environments with matching names (dev, staging, prod).
                Use with caution if workspaces should have different API keys.
              </p>
            </div>
            
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setShowCopyModal(false);
                  setSelectedWorkspace('');
                  setCopyWithCredentials(false);
                }}
                style={{
                  padding: '0.6rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleCopyToWorkspace}
                disabled={isCopying || !selectedWorkspace}
                style={{
                  padding: '0.6rem 1.5rem',
                  background: '#00ff41',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#050505',
                  fontWeight: 600,
                  cursor: isCopying || !selectedWorkspace ? 'not-allowed' : 'pointer',
                  opacity: isCopying || !selectedWorkspace ? 0.6 : 1,
                }}
              >
                {isCopying ? 'Copying...' : 'Copy Integration'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
