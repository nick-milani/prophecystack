'use client';

import { useState, useEffect, useCallback } from 'react';

interface Job {
  id: string;
  name: string;
  description: string;
  stats: Record<string, number>;
  isRunning: boolean;
}

interface RunningJob {
  id: string;
  type: string;
  status: string;
  progress: number;
  progressText: string | null;
}

interface RecentJob {
  id: string;
  type: string;
  status: string;
  progress: number;
  progressText: string | null;
  triggeredBy: string;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

interface JobStartResult {
  status: 'started' | 'already_running';
  message: string;
  jobId: string;
}

export default function AdminJobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [runningJobs, setRunningJobs] = useState<RunningJob[]>([]);
  const [recentJobs, setRecentJobs] = useState<RecentJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [startingJob, setStartingJob] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<JobStartResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/jobs');
      if (!res.ok) {
        throw new Error('Failed to fetch jobs');
      }
      const data = await res.json();
      setJobs(data.jobs || []);
      setRunningJobs(data.runningJobs || []);
      setRecentJobs(data.recentJobs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Poll for updates when there are running jobs
  useEffect(() => {
    if (runningJobs.length === 0) return;

    const interval = setInterval(() => {
      fetchJobs();
    }, 2000); // Poll every 2 seconds

    return () => clearInterval(interval);
  }, [runningJobs.length, fetchJobs]);

  async function runJob(jobId: string) {
    setStartingJob(jobId);
    setLastResult(null);
    setError(null);

    try {
      const res = await fetch('/api/admin/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job: jobId }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to start job');
      }

      setLastResult(data);
      // Refresh to show running job
      await fetchJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setStartingJob(null);
    }
  }

  function getStatusBadge(status: string) {
    const colors: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800',
      running: 'bg-blue-100 text-blue-800',
      completed: 'bg-green-100 text-green-800',
      failed: 'bg-red-100 text-red-800',
    };
    return colors[status] || 'bg-gray-100 text-gray-800';
  }

  if (loading) {
    return (
      <div className="p-8">
        <h1 className="text-2xl font-bold mb-4">Admin Jobs</h1>
        <p className="text-gray-500">Loading...</p>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-4xl">
      <h1 className="text-2xl font-bold mb-2">Admin Jobs</h1>
      <p className="text-gray-500 mb-6">
        Run system jobs in the background. Jobs process asynchronously and don&apos;t block the UI.
      </p>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded mb-6">
          {error}
          <button onClick={() => setError(null)} className="ml-4 underline">Dismiss</button>
        </div>
      )}

      {lastResult && (
        <div className={`border px-4 py-3 rounded mb-6 ${
          lastResult.status === 'started' 
            ? 'bg-green-50 border-green-200 text-green-700' 
            : 'bg-yellow-50 border-yellow-200 text-yellow-700'
        }`}>
          <strong>{lastResult.status === 'started' ? '✓ Job Started:' : '⚠ Already Running:'}</strong>{' '}
          {lastResult.message}
          <p className="text-xs mt-1 opacity-70">Job ID: {lastResult.jobId}</p>
        </div>
      )}

      {/* Running Jobs Indicator */}
      {runningJobs.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          <h3 className="font-semibold text-blue-800 mb-2">🔄 Jobs in Progress</h3>
          <div className="space-y-2">
            {runningJobs.map((job) => (
              <div key={job.id} className="flex items-center gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{job.type.replace(/_/g, ' ')}</span>
                    <span className={`text-xs px-2 py-0.5 rounded ${getStatusBadge(job.status)}`}>
                      {job.status}
                    </span>
                  </div>
                  {job.progressText && (
                    <p className="text-sm text-blue-600">{job.progressText}</p>
                  )}
                </div>
                <div className="w-32 bg-blue-200 rounded-full h-2">
                  <div 
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${job.progress}%` }}
                  />
                </div>
                <span className="text-sm text-blue-600 w-12">{job.progress}%</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-blue-500 mt-2">Auto-refreshing every 2 seconds...</p>
        </div>
      )}

      {/* Available Jobs */}
      <div className="space-y-4 mb-8">
        {jobs.map((job) => (
          <div
            key={job.id}
            className="border rounded-lg p-4 bg-white shadow-sm"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-lg">{job.name}</h3>
                  {job.isRunning && (
                    <span className="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800 animate-pulse">
                      Running
                    </span>
                  )}
                </div>
                <p className="text-gray-500 text-sm mt-1">{job.description}</p>
                
                {/* Stats */}
                <div className="flex gap-4 mt-2">
                  {Object.entries(job.stats).map(([key, value]) => (
                    <span key={key} className="text-xs bg-gray-100 px-2 py-1 rounded">
                      {key.replace(/([A-Z])/g, ' $1').trim()}: <strong>{value}</strong>
                    </span>
                  ))}
                </div>
              </div>

              <button
                onClick={() => runJob(job.id)}
                disabled={startingJob !== null || job.isRunning}
                className={`px-4 py-2 rounded font-medium transition-colors ${
                  startingJob === job.id
                    ? 'bg-yellow-500 text-white cursor-wait'
                    : job.isRunning
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : startingJob !== null
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
              >
                {startingJob === job.id ? 'Starting...' : job.isRunning ? 'In Progress' : 'Run Now'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Jobs History */}
      {recentJobs.length > 0 && (
        <div>
          <h3 className="font-semibold mb-3">Recent Job History</h3>
          <div className="border rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-4 py-2">Job</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th className="text-left px-4 py-2">Started</th>
                  <th className="text-left px-4 py-2">Duration</th>
                </tr>
              </thead>
              <tbody>
                {recentJobs.slice(0, 10).map((job) => (
                  <tr key={job.id} className="border-t">
                    <td className="px-4 py-2 font-medium">
                      {job.type.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-2">
                      <span className={`text-xs px-2 py-0.5 rounded ${getStatusBadge(job.status)}`}>
                        {job.status}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-gray-500">
                      {job.startedAt ? new Date(job.startedAt).toLocaleString() : 'Pending'}
                    </td>
                    <td className="px-4 py-2 text-gray-500">
                      {job.startedAt && job.completedAt 
                        ? `${Math.round((new Date(job.completedAt).getTime() - new Date(job.startedAt).getTime()) / 1000)}s`
                        : job.status === 'running' 
                        ? 'In progress...'
                        : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="mt-8 p-4 bg-gray-50 rounded-lg">
        <h3 className="font-semibold mb-2">Quick Actions</h3>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => runJob('rotate_templates')}
            disabled={startingJob !== null || jobs.find(j => j.id === 'rotate_templates')?.isRunning}
            className="px-3 py-1.5 text-sm bg-purple-600 text-white rounded hover:bg-purple-700 disabled:opacity-50"
          >
            🔄 Rotate Templates
          </button>
          <button
            onClick={() => runJob('seed_templates')}
            disabled={startingJob !== null || jobs.find(j => j.id === 'seed_templates')?.isRunning}
            className="px-3 py-1.5 text-sm bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
          >
            🌱 Seed Templates
          </button>
          <button
            onClick={() => runJob('evaluate_reports')}
            disabled={startingJob !== null || jobs.find(j => j.id === 'evaluate_reports')?.isRunning}
            className="px-3 py-1.5 text-sm bg-orange-600 text-white rounded hover:bg-orange-700 disabled:opacity-50"
          >
            📋 Evaluate Reports
          </button>
          <button
            onClick={fetchJobs}
            className="px-3 py-1.5 text-sm bg-gray-600 text-white rounded hover:bg-gray-700"
          >
            ↻ Refresh Status
          </button>
        </div>
      </div>
    </div>
  );
}
