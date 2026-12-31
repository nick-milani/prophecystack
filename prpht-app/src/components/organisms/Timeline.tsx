'use client';

import React, { useMemo, useCallback } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useBuilderStore, useAgentStore } from '@/lib/store';
import { TimelineStep } from '@/components/molecules/TimelineStep';
import * as propheciesApi from '@/lib/api/prophecies';

export const Timeline = () => {
  const {
    steps,
    stepsLoading,
    currentOpenStepId,
    testingStepId,
    prophecyId,
    setCurrentOpenStepId,
    reorderSteps,
    updateStep,
    updateStepInDb,
    removeStep,
    deleteStepFromDb,
  } = useBuilderStore();
  
  const isPanelVisible = !!currentOpenStepId;
  const { setMode, setPendingMessage, addContextChip, clearContextChips, clearChat } = useAgentStore();
  const prophecyTitle = useBuilderStore((state) => state.prophecyTitle);

  const handleAddStep = () => {
    // Clear existing context chips and add prophecy context chip
    clearContextChips();
    
    if (prophecyId && prophecyTitle) {
      addContextChip({
        type: 'prophecy',
        label: prophecyTitle,
        addedAt: new Date(),
        data: {
          prophecyId,
          prophecyName: prophecyTitle,
          // Include step summary for context
          stepNames: steps.map(s => s.title),
        },
      });
    }
    
    // Open agent - let the user say what they want
    setMode('agent');
    // Don't auto-send a message - let the user type what kind of step they want
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5, // 5px drag threshold
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id && prophecyId) {
      const oldIndex = steps.findIndex((step) => step.id === active.id);
      const newIndex = steps.findIndex((step) => step.id === over.id);

      const newOrder = arrayMove(steps, oldIndex, newIndex);
      const stepIds = newOrder.map((step) => step.id);
      
      // Update local state immediately for responsive UI
      reorderSteps(stepIds);
      
      // Save to database
      try {
        await propheciesApi.reorderSteps(prophecyId, stepIds);
        
        // Trigger auto-save to create edit history event
        // Wait a bit to ensure step orders are fully persisted
        try {
          await new Promise(resolve => setTimeout(resolve, 200));
          await fetch(`/api/prophecies/${prophecyId}/auto-save`, {
            method: 'POST',
          });
        } catch (autoSaveError) {
          // Non-critical - edit history creation failed but reorder was saved
          console.warn('Failed to create edit history for step reorder:', autoSaveError);
        }
      } catch (error) {
        console.error('Failed to save step reorder:', error);
        // Revert local state on failure
        const originalOrder = arrayMove(steps, newIndex, oldIndex);
        reorderSteps(originalOrder.map((step) => step.id));
      }
    }
  };

  const handleToggleEnabled = async (stepId: string) => {
    const step = steps.find((s) => s.id === stepId);
    if (step) {
      const newIsEnabled = !step.isEnabled;
      // When re-enabling a step, reset it to untested since it needs to be tested again
      const newValidationStatus = newIsEnabled ? 'untested' : step.validationStatus;
      
      // Update local state immediately for responsive UI
      updateStep(stepId, {
        isEnabled: newIsEnabled,
        validationStatus: newValidationStatus,
      });
      
      // Sync to database (only for saved steps)
      if (!stepId.match(/^step-\d+-\d/)) {
        const success = await updateStepInDb(stepId, { 
          isEnabled: newIsEnabled,
          validationStatus: newValidationStatus,
        });
        
        if (!success) {
          // Revert local state on failure
          updateStep(stepId, {
            isEnabled: step.isEnabled,
            validationStatus: step.validationStatus,
          });
          console.error('Failed to save step enabled state');
        }
      }
    }
  };

  const handleToggleParallel = async (stepId: string) => {
    const stepIndex = steps.findIndex((s) => s.id === stepId);
    if (stepIndex === 0) return; // First step can't be parallel

    const step = steps[stepIndex];
    const previousStep = steps[stepIndex - 1];
    
    // Helper to persist parallelGroupId to DB
    const persistParallelGroup = async (id: string, parallelGroupId: string | undefined | null) => {
      if (!id.match(/^step-\d+-\d/)) {
        await updateStepInDb(id, { parallelGroupId: parallelGroupId || undefined });
      }
    };

    if (step.parallelGroupId) {
      // Remove from parallel group
      const groupId = step.parallelGroupId;
      
      // Check if there are other steps in this group BEFORE unlinking
      const remainingStepsInGroup = steps.filter(
        (s) => s.id !== stepId && s.parallelGroupId === groupId
      );
      
      // If only one step will remain, unlink both at once
      if (remainingStepsInGroup.length === 1) {
        // Use setSteps to batch update both steps atomically
        const updatedSteps = steps.map((s) => {
          if (s.id === stepId || s.id === remainingStepsInGroup[0].id) {
            return { ...s, parallelGroupId: undefined };
          }
          return s;
        });
        useBuilderStore.getState().setSteps(updatedSteps);
        useBuilderStore.getState().markUnsavedChanges();
        
        // Persist both changes to DB
        await Promise.all([
          persistParallelGroup(stepId, null),
          persistParallelGroup(remainingStepsInGroup[0].id, null),
        ]);
      } else {
        // Multiple steps remain in group, just unlink this one
        updateStep(stepId, { parallelGroupId: undefined });
        await persistParallelGroup(stepId, null);
      }
    } else {
      // Add to parallel group with previous step
      // Use existing groupId if previous step already has one, otherwise create new
      const generateGroupId = () => `group-${Date.now()}`;
      const groupId = previousStep.parallelGroupId || generateGroupId();
      
      // Use setSteps to batch update both steps atomically
      const updatedSteps = steps.map((s) => {
        if (s.id === stepId || s.id === previousStep.id) {
          return { ...s, parallelGroupId: groupId };
        }
        return s;
      });
      useBuilderStore.getState().setSteps(updatedSteps);
      useBuilderStore.getState().markUnsavedChanges();
      
      // Persist both changes to DB
      await Promise.all([
        persistParallelGroup(stepId, groupId),
        persistParallelGroup(previousStep.id, groupId),
      ]);
    }
  };

  const handleTestStep = useCallback(async (stepId: string) => {
    const step = steps.find((s) => s.id === stepId);
    if (!step || !step.isEnabled) return;

    const { prophecyId } = useBuilderStore.getState();

    // Set testing state
    useBuilderStore.getState().setTestingStepId(stepId);

    try {
      // Check if this is a local-only step (not saved to database yet)
      const isLocalStep = stepId.match(/^step-\d+-\d/);

      if (isLocalStep || !prophecyId) {
        // Run local test for unsaved steps
        console.log('Running local test for unsaved step...');
        
        const stepIndex = steps.findIndex(s => s.id === stepId);
        const previousSteps: Record<string, { output: unknown }> = {};
        for (let i = 0; i < stepIndex; i++) {
          const s = steps[i];
          previousSteps[s.title] = { output: null };
        }

        try {
          const sandbox = {
            console: {
              log: (...args: unknown[]) => console.log('[Step]', ...args),
              error: (...args: unknown[]) => console.error('[Step]', ...args),
              warn: (...args: unknown[]) => console.warn('[Step]', ...args),
            },
            getStepData: (stepName: string) => previousSteps[stepName]?.output ?? null,
            steps: previousSteps,
            JSON, Date, Math, String, Number, Array, Object, Boolean, Promise, setTimeout,
            fetch: typeof fetch !== 'undefined' ? fetch : undefined,
          };

          const wrappedCode = `
            return (async function(context) {
              with(context) {
                ${step.code}
              }
            })(this);
          `;
          
          const fn = new Function(wrappedCode);
          await fn.call(sandbox);
          
          updateStep(stepId, {
            validationStatus: 'validated',
            lastTestedAt: new Date(),
          });
        } catch (execError: any) {
          console.error('Local step execution failed:', execError);
          updateStep(stepId, {
            validationStatus: 'failed',
            lastTestedAt: new Date(),
          });
        }
      } else {
        // Call real execution API for saved steps
        const result = await propheciesApi.testProphecyStep(prophecyId, stepId);

        updateStep(stepId, {
          validationStatus: result.status === 'success' ? 'validated' : 'failed',
          lastTestedAt: new Date(),
        });
      }
    } catch (error) {
      console.error('Step test failed:', error);
      updateStep(stepId, {
        validationStatus: 'failed',
        lastTestedAt: new Date(),
      });
    } finally {
      useBuilderStore.getState().setTestingStepId(null);
    }
  }, [steps, updateStep]);

  const handleDeleteStep = useCallback(async (stepId: string) => {
    // If there's only one step, don't allow deletion
    if (steps.length <= 1) {
      alert('Cannot delete the last step');
      return;
    }

    // Close panel if this step is open
    if (currentOpenStepId === stepId) {
      setCurrentOpenStepId(null);
    }

    // If we have a prophecyId, delete from database first
    if (prophecyId) {
      const success = await deleteStepFromDb(stepId);
      if (!success) {
        alert('Failed to delete step from database');
        return;
      }
    }
    
    // Always update local state
    removeStep(stepId);
  }, [steps.length, currentOpenStepId, prophecyId, setCurrentOpenStepId, deleteStepFromDb, removeStep]);

  // Group steps by parallel execution - using useMemo for pure computation
  const groupedSteps = useMemo(() => {
    const result: Array<{ isGroup: boolean; steps: typeof steps }> = [];
    let currentGroup: typeof steps = [];
    let currentGroupId: string | undefined;

    steps.forEach((step) => {
      if (step.parallelGroupId) {
        if (step.parallelGroupId === currentGroupId) {
          currentGroup = [...currentGroup, step];
        } else {
          if (currentGroup.length > 0) {
            result.push({ isGroup: true, steps: currentGroup });
          }
          currentGroup = [step];
          currentGroupId = step.parallelGroupId;
        }
      } else {
        if (currentGroup.length > 0) {
          result.push({ isGroup: true, steps: currentGroup });
          currentGroup = [];
          currentGroupId = undefined;
        }
        result.push({ isGroup: false, steps: [step] });
      }
    });

    if (currentGroup.length > 0) {
      result.push({ isGroup: true, steps: currentGroup });
    }
    
    return result;
  }, [steps]);

  return (
    <div
      style={{
        height: '100%',
        overflowY: 'auto',
        padding: '1.75rem 2rem',
        position: 'relative',
        background: 'radial-gradient(circle at top left, rgba(0,255,65,0.08), transparent 55%)',
        borderRight: isPanelVisible ? '1px solid rgba(0,255,65,0.25)' : 'none',
        minHeight: 0,
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={steps.map((s) => s.id)}
          strategy={verticalListSortingStrategy}
        >
          <div
            style={{
              position: 'relative',
              marginLeft: '0.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            {stepsLoading ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '3rem 0',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    border: '3px solid rgba(0,255,65,0.2)',
                    borderTopColor: '#00ff41',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite',
                    marginBottom: '1rem',
                  }}
                />
                <style>{`
                  @keyframes spin {
                    0% { transform: rotate(0deg); }
                    100% { transform: rotate(360deg); }
                  }
                `}</style>
                <p style={{ color: '#9a9ab5' }}>Loading steps...</p>
              </div>
            ) : steps.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '3rem 0',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '3.75rem', marginBottom: '1rem' }}>🤖</div>
                <h3
                  style={{
                    fontSize: '1.25rem',
                    fontWeight: 600,
                    color: '#f2f2ff',
                    marginBottom: '0.5rem',
                  }}
                >
                  No steps yet
                </h3>
                <p style={{ color: '#9a9ab5', marginBottom: '1rem' }}>
                  Add your first step to get started
                </p>
                <button
                  onClick={handleAddStep}
                  style={{
                    background: 'rgba(0,255,65,0.15)',
                    border: '1px solid rgba(0,255,65,0.4)',
                    color: '#00ff41',
                    padding: '0.75rem 1.5rem',
                    borderRadius: '8px',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    transition: 'all 0.2s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(0,255,65,0.25)';
                    e.currentTarget.style.borderColor = '#00ff41';
                    e.currentTarget.style.transform = 'translateY(-1px)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                    e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
                    e.currentTarget.style.transform = 'translateY(0)';
                  }}
                >
                  <span style={{ fontSize: '1rem' }}>+</span>
                  Add First Step
                </button>
              </div>
            ) : (
              groupedSteps.map((group, groupIndex) => (
                <div key={groupIndex}>
                  {group.isGroup ? (
                    <div
                      style={{
                        paddingLeft: '2rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                        position: 'relative',
                        marginBottom: '0.5rem',
                      }}
                    >
                      {/* Parallel group indicator */}
                      <div
                        style={{
                          position: 'absolute',
                          left: '-1.05rem',
                          top: 0,
                          bottom: 0,
                          width: '3px',
                          background: 'linear-gradient(180deg, #00ff41, transparent)',
                          borderRadius: '2px',
                        }}
                      />
                      {group.steps.map((step, stepIndex) => (
                        <SortableTimelineStep
                          key={step.id}
                          step={step}
                          isOpen={currentOpenStepId === step.id}
                          isFirstStep={steps[0]?.id === step.id}
                          isTesting={testingStepId === step.id}
                          onOpenStep={() => setCurrentOpenStepId(step.id)}
                          onToggleEnabled={() => handleToggleEnabled(step.id)}
                          onToggleParallel={() => handleToggleParallel(step.id)}
                          onTestStep={() => handleTestStep(step.id)}
                          onDeleteStep={() => handleDeleteStep(step.id)}
                        />
                      ))}
                    </div>
                  ) : (
                    group.steps.map((step) => (
                      <SortableTimelineStep
                        key={step.id}
                        step={step}
                        isOpen={currentOpenStepId === step.id}
                        isFirstStep={steps[0]?.id === step.id}
                        isTesting={testingStepId === step.id}
                        onOpenStep={() => setCurrentOpenStepId(step.id)}
                        onToggleEnabled={() => handleToggleEnabled(step.id)}
                        onToggleParallel={() => handleToggleParallel(step.id)}
                        onTestStep={() => handleTestStep(step.id)}
                        onDeleteStep={() => handleDeleteStep(step.id)}
                      />
                    ))
                  )}
                </div>
              ))
            )}

            {/* Add/Edit Step Button - opens agent to create or modify steps */}
            {steps.length > 0 && (
              <button
                onClick={handleAddStep}
                style={{
                  marginTop: '0.75rem',
                  marginLeft: '0.5rem',
                  background: 'transparent',
                  border: '2px dashed rgba(139,92,246,0.3)',
                  color: '#a78bfa',
                  padding: '1rem 1.5rem',
                  borderRadius: '12px',
                  fontSize: '0.9rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  transition: 'all 0.2s ease',
                  width: 'calc(100% - 0.5rem)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(139,92,246,0.08)';
                  e.currentTarget.style.borderColor = 'rgba(139,92,246,0.5)';
                  e.currentTarget.style.color = '#c4b5fd';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'transparent';
                  e.currentTarget.style.borderColor = 'rgba(139,92,246,0.3)';
                  e.currentTarget.style.color = '#a78bfa';
                }}
              >
                <span style={{ fontSize: '1.1rem' }}>✨</span>
                Add or Edit Steps with AI
              </button>
            )}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
};

// Sortable wrapper for TimelineStep
function SortableTimelineStep(props: React.ComponentProps<typeof TimelineStep>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: props.step.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  // Filter listeners to exclude button clicks
  const filteredListeners = {
    ...listeners,
    onPointerDown: (e: React.PointerEvent) => {
      const target = e.target as HTMLElement;
      // Don't activate drag if clicking on a button or control area
      if (target.tagName === 'BUTTON' || target.closest('button') || target.closest('[style*="zIndex: 30"]')) {
        return;
      }
      // Allow drag from anywhere else
      listeners?.onPointerDown?.(e);
    },
  };

  return (
    <div 
      ref={setNodeRef} 
      style={{
        ...style,
        pointerEvents: 'auto' as const,
      }} 
      {...attributes}
      {...filteredListeners}
    >
      <TimelineStep {...props} dragListeners={undefined} />
    </div>
  );
}

