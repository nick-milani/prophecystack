'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useBuilderStore } from '@/lib/store';
import { BuilderView } from '@/components/views/BuilderView';
import { getProphecyBuilderData } from '@/lib/api/prophecies';
import { MinScreenWarning } from '@/components/molecules/MinScreenWarning';

export default function BuilderPage() {
  const params = useParams();
  const prophecyId = params.id as string;
  const builderStore = useBuilderStore();

  useEffect(() => {
    // Immediately set the prophecyId to prevent race conditions
    // (user clicking "Test All Steps" before async fetch completes)
    builderStore.setProphecyId(prophecyId);
    // Mark as loading and clear steps to prevent showing stale data
    builderStore.setStepsLoading(true);
    builderStore.setSteps([]);
    
    // Fetch prophecy builder data
    const loadProphecy = async () => {
      try {
        const data = await getProphecyBuilderData(prophecyId);
        
        // Verify we're still on the same prophecy (user might have navigated away)
        if (useBuilderStore.getState().prophecyId !== prophecyId) {
          return; // Abort - user navigated to different prophecy
        }
        
        builderStore.setProphecyTitle(data.prophecy.name, true); // fromLoad = true to avoid marking as unsaved
        builderStore.setWorkspace(data.workspace.id, data.workspace.name);
        builderStore.setSteps(data.steps);
        builderStore.setStepsLoading(false); // Loading complete
        
        // Set versioning data
        if (data.version) {
          builderStore.setCurrentVersion(data.version);
          builderStore.setLastTestedVersion(data.version);
        }
        
        // Reset change tracking after load (fresh state from DB)
        builderStore.resetChangeTracking();
        
        if (data.deployedVersions) {
          Object.entries(data.deployedVersions).forEach(([env, version]) => {
            builderStore.setDeployedVersion(env as 'dev' | 'test' | 'prod', version);
          });
        }
        
        // Load edit history (in reverse order so newest is first)
        if (data.editHistory && data.editHistory.length > 0) {
          // Clear existing history first
          // Then add entries in reverse order (oldest first, so newest ends up on top)
          const reversedHistory = [...data.editHistory].reverse();
          reversedHistory.forEach((edit) => {
            builderStore.addEditHistoryEntry(edit.description, edit.version);
          });
        }
      } catch (error) {
        console.error('Failed to load prophecy:', error);
        // Fallback: set basic info
        builderStore.setProphecyId(prophecyId);
        builderStore.setProphecyTitle('Untitled Prophecy');
        builderStore.setSteps([]);
        builderStore.setStepsLoading(false); // Loading complete (even on error)
      }
    };

    loadProphecy();
  }, [prophecyId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Note: We intentionally don't include builderStore in dependencies to avoid
  // reloading data every time the store updates, which would overwrite user changes

  return (
    <>
      <MinScreenWarning minWidth={768} />
      <BuilderView />
    </>
  );
}

