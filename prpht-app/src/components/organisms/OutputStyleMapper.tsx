'use client';

import { useState, useEffect } from 'react';
import { OutputStyleSelector } from '@/components/molecules/OutputStyleSelector';
import { SlotMappingRow } from '@/components/molecules/SlotMappingRow';
import type { OutputMapping, OutputStyle, SlotDefinition, FieldMapping, AvailableField } from '@/lib/types/output-mapping';
import { SLOT_DEFINITIONS, getSlotsForStyle } from '@/lib/types/output-mapping';

interface OutputStyleMapperProps {
  prophecyId: string;
  currentOutputStyle: OutputStyle;
  currentMapping: OutputMapping | null;
  onStyleChange: (style: OutputStyle) => Promise<void>;
  onMappingChange: (mapping: OutputMapping) => Promise<void>;
}

export const OutputStyleMapper = ({
  prophecyId,
  currentOutputStyle,
  currentMapping,
  onStyleChange,
  onMappingChange,
}: OutputStyleMapperProps) => {
  const [outputStyle, setOutputStyle] = useState<OutputStyle>(currentOutputStyle);
  const [outputMapping, setOutputMapping] = useState<OutputMapping>(
    currentMapping || {
      version: 1,
      style: currentOutputStyle,
      slots: {},
      imagePosition: 'top', // Default to top (matching iOS)
    }
  );
  const [availableFields, setAvailableFields] = useState<AvailableField[]>([]);
  const [isLoadingFields, setIsLoadingFields] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAutoMapping, setIsAutoMapping] = useState(false);

  // Sync state when props change (e.g., when store loads mapping)
  useEffect(() => {
    console.log('[OutputStyleMapper] Props changed:', { 
      hasCurrentMapping: !!currentMapping, 
      currentOutputStyle,
      currentMapping,
      mappingStyle: currentMapping?.style
    });
    if (currentMapping) {
      console.log('[OutputStyleMapper] Setting mapping from props:', currentMapping);
      // Ensure slots is always an object (never undefined)
      setOutputMapping({
        ...currentMapping,
        slots: currentMapping.slots || {},
        imagePosition: currentMapping.imagePosition, // Preserve imagePosition
      });
      // Prioritize style from mapping if it exists, otherwise use prop
      if (currentMapping.style) {
        setOutputStyle(currentMapping.style);
      } else {
        setOutputStyle(currentOutputStyle);
      }
    } else {
      // Only reset if we don't have a mapping from API
      setOutputMapping({
        version: 1,
        style: currentOutputStyle,
        slots: {},
        imagePosition: 'top', // Default to top
      });
      setOutputStyle(currentOutputStyle);
    }
  }, [currentMapping, currentOutputStyle]);

  // Fetch available fields when component mounts or prophecyId changes
  useEffect(() => {
    fetchAvailableFields();
  }, [prophecyId]);

  // Update mapping when style changes (but only if user explicitly changed it)
  useEffect(() => {
    if (outputMapping.style !== outputStyle && outputStyle !== currentOutputStyle) {
      setOutputMapping({
        ...outputMapping,
        style: outputStyle,
        slots: outputMapping.slots || {}, // Ensure slots exists
        // Reset slots when style changes (user can remap) - but keep structure
      });
    }
  }, [outputStyle]);

  const fetchAvailableFields = async () => {
    setIsLoadingFields(true);
    try {
      // Use desktop API endpoint with session-based auth
      const response = await fetch(`/api/prophecies/${prophecyId}/available-fields`);
      if (response.ok) {
        const data = await response.json();
        console.log('[OutputStyleMapper] Fetched available fields:', data.availableFields?.length || 0, 'fields');
        console.log('[OutputStyleMapper] Current mapping from API:', data.currentMapping);
        setAvailableFields(data.availableFields || []);
        
        // If there's a current mapping from the API, use it (but only if we don't already have one from props)
        if (data.currentMapping) {
          // Only update if we don't have a mapping from props, or if API has a more complete one
          if (!currentMapping || Object.keys(data.currentMapping.slots || {}).length > 0) {
            console.log('[OutputStyleMapper] Setting mapping from API:', data.currentMapping);
            // Ensure slots is always an object (never undefined)
            setOutputMapping({
              ...data.currentMapping,
              slots: data.currentMapping.slots || {},
            });
            if (data.currentMapping.style) {
              setOutputStyle(data.currentMapping.style);
            }
          }
        } else if (data.currentStyle && !currentMapping) {
          // At least set the style if we have it and no mapping exists
          setOutputStyle(data.currentStyle);
        }
      } else {
        console.error('[OutputStyleMapper] Failed to fetch available fields:', response.status, response.statusText);
      }
    } catch (error) {
      console.error('[OutputStyleMapper] Failed to fetch available fields:', error);
    } finally {
      setIsLoadingFields(false);
    }
  };

  const handleStyleChange = async (newStyle: OutputStyle) => {
    setOutputStyle(newStyle);
    await onStyleChange(newStyle);
  };

  const handleSlotMappingChange = (slot: SlotDefinition, mapping: FieldMapping | null) => {
    // Ensure outputMapping and slots exist
    const currentSlots = outputMapping?.slots || {};
    const newMapping: OutputMapping = outputMapping ? {
      ...outputMapping,
      slots: { ...currentSlots }, // Create a new object to avoid mutation issues
    } : {
      version: 1,
      style: outputStyle,
      slots: { ...currentSlots },
    };

    // Update mapping based on slot type
    switch (slot.id) {
      case 'headline':
        newMapping.slots.headline = mapping || undefined;
        break;
      case 'preview':
        newMapping.slots.preview = mapping || undefined;
        break;
      case 'fullContent':
        newMapping.slots.fullContent = mapping || undefined;
        break;
      case 'images':
        newMapping.slots.images = mapping || undefined;
        break;
      case 'items.label':
        if (!newMapping.slots.items) newMapping.slots.items = [];
        if (newMapping.slots.items.length === 0) {
          newMapping.slots.items.push({ label: mapping || { source: 'static', fieldPath: '' } });
        } else {
          newMapping.slots.items[0].label = mapping || { source: 'static', fieldPath: '' };
        }
        break;
      case 'items.sublabel':
        if (!newMapping.slots.items) newMapping.slots.items = [];
        if (newMapping.slots.items.length === 0) {
          newMapping.slots.items.push({ 
            label: { source: 'static', fieldPath: '' }, 
            sublabel: mapping || undefined 
          });
        } else {
          newMapping.slots.items[0].sublabel = mapping || undefined;
        }
        break;
      case 'items.icon':
        if (!newMapping.slots.items) newMapping.slots.items = [];
        if (newMapping.slots.items.length === 0) {
          newMapping.slots.items.push({ 
            label: { source: 'static', fieldPath: '' }, 
            icon: mapping || undefined 
          });
        } else {
          newMapping.slots.items[0].icon = mapping || undefined;
        }
        break;
      case 'items.emoji':
        if (!newMapping.slots.items) newMapping.slots.items = [];
        if (newMapping.slots.items.length === 0) {
          newMapping.slots.items.push({ 
            label: { source: 'static', fieldPath: '' }, 
            emoji: mapping || undefined 
          });
        } else {
          newMapping.slots.items[0].emoji = mapping || undefined;
        }
        break;
      case 'items.image':
        if (!newMapping.slots.items) newMapping.slots.items = [];
        if (newMapping.slots.items.length === 0) {
          newMapping.slots.items.push({ 
            label: { source: 'static', fieldPath: '' }, 
            image: mapping || undefined 
          });
        } else {
          newMapping.slots.items[0].image = mapping || undefined;
        }
        break;
      case 'stats.value':
        if (!newMapping.slots.stats) newMapping.slots.stats = [];
        if (newMapping.slots.stats.length === 0) {
          newMapping.slots.stats.push({
            value: mapping || { source: 'static', fieldPath: '' },
            label: { source: 'static', fieldPath: '' },
          });
        } else {
          newMapping.slots.stats[0].value = mapping || { source: 'static', fieldPath: '' };
        }
        break;
      case 'stats.label':
        if (!newMapping.slots.stats) newMapping.slots.stats = [];
        if (newMapping.slots.stats.length === 0) {
          newMapping.slots.stats.push({
            value: { source: 'static', fieldPath: '' },
            label: mapping || { source: 'static', fieldPath: '' },
          });
        } else {
          newMapping.slots.stats[0].label = mapping || { source: 'static', fieldPath: '' };
        }
        break;
      case 'stats.emoji':
        if (!newMapping.slots.stats) newMapping.slots.stats = [];
        if (newMapping.slots.stats.length === 0) {
          newMapping.slots.stats.push({
            value: { source: 'static', fieldPath: '' },
            label: { source: 'static', fieldPath: '' },
            emoji: mapping || undefined,
          });
        } else {
          newMapping.slots.stats[0].emoji = mapping || undefined;
        }
        break;
      case 'stats.trend':
        if (!newMapping.slots.stats) newMapping.slots.stats = [];
        if (newMapping.slots.stats.length === 0) {
          newMapping.slots.stats.push({
            value: { source: 'static', fieldPath: '' },
            label: { source: 'static', fieldPath: '' },
            trend: mapping || undefined,
          });
        } else {
          newMapping.slots.stats[0].trend = mapping || undefined;
        }
        break;
    }

    setOutputMapping(newMapping);
  };

  const getCurrentMapping = (slot: SlotDefinition): FieldMapping | null => {
    // Use safeOutputMapping which always has slots initialized
    const slots = safeOutputMapping?.slots;
    if (!slots) {
      return null;
    }
    
    switch (slot.id) {
      case 'headline':
        return slots.headline || null;
      case 'preview':
        return slots.preview || null;
      case 'fullContent':
        return slots.fullContent || null;
      case 'images':
        return slots.images || null;
      case 'items.label':
        return slots.items?.[0]?.label || null;
      case 'items.sublabel':
        return slots.items?.[0]?.sublabel || null;
      case 'items.icon':
        return slots.items?.[0]?.icon || null;
      case 'items.emoji':
        return slots.items?.[0]?.emoji || null;
      case 'items.image':
        return slots.items?.[0]?.image || null;
      case 'stats.value':
        return slots.stats?.[0]?.value || null;
      case 'stats.label':
        return slots.stats?.[0]?.label || null;
      case 'stats.emoji':
        return slots.stats?.[0]?.emoji || null;
      case 'stats.trend':
        return slots.stats?.[0]?.trend || null;
      default:
        return null;
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onMappingChange(outputMapping);
    } catch (error) {
      console.error('Failed to save mapping:', error);
      alert('Failed to save mapping. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = () => {
    if (confirm('Clear all field mappings? This will reset all slots to empty.')) {
      setOutputMapping({
        version: 1,
        style: outputStyle,
        slots: {},
        imagePosition: outputMapping?.imagePosition || 'top', // Preserve imagePosition
      });
    }
  };

  const handleAutoMap = async () => {
    if (availableFields.length === 0) {
      alert('No fields available. Run your prophecy at least once to detect available output fields.');
      return;
    }

    setIsAutoMapping(true);
    try {
      const response = await fetch(`/api/prophecies/${prophecyId}/auto-map`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to auto-map fields');
      }

      const data = await response.json();
      
      // Apply the suggested mapping (ensure slots exists)
      setOutputMapping({
        ...data.mapping,
        slots: data.mapping.slots || {},
        imagePosition: data.mapping.imagePosition, // Preserve imagePosition
      });
      
      // Optionally update the style if it was suggested
      if (data.suggestedStyle && data.suggestedStyle !== outputStyle) {
        setOutputStyle(data.suggestedStyle);
        await onStyleChange(data.suggestedStyle);
      }

      console.log('[OutputStyleMapper] Auto-mapped fields:', data);
    } catch (error) {
      console.error('Failed to auto-map fields:', error);
      alert(error instanceof Error ? error.message : 'Failed to auto-map fields. Please try again.');
    } finally {
      setIsAutoMapping(false);
    }
  };

  // Ensure outputMapping.slots always exists before rendering
  // Handle case where outputMapping might be null/undefined
  const safeOutputMapping: OutputMapping = outputMapping ? {
    version: outputMapping.version || 1,
    style: outputMapping.style || outputStyle,
    slots: outputMapping.slots || {},
    imagePosition: outputMapping.imagePosition, // Preserve imagePosition
  } : {
    version: 1,
    style: outputStyle,
    slots: {},
    imagePosition: 'top', // Default to top
  };
  
  const slotsForStyle = getSlotsForStyle(outputStyle);
  const universalSlots = slotsForStyle.filter(s => s.id === 'headline');
  const contentSlots = slotsForStyle.filter(s => ['preview', 'fullContent', 'images'].includes(s.id));
  const itemSlots = slotsForStyle.filter(s => s.id.startsWith('items.'));
  const statSlots = slotsForStyle.filter(s => s.id.startsWith('stats.'));

  // Debug logging to help troubleshoot slot visibility
  console.log('[OutputStyleMapper] Slot visibility check:', {
    outputStyle,
    slotsForStyleCount: slotsForStyle.length,
    contentSlotsCount: contentSlots.length,
    hasImagesSlot: contentSlots.some(s => s.id === 'images'),
    allSlotIds: slotsForStyle.map(s => s.id),
  });

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.5rem',
        height: '100%',
        overflowY: 'auto',
      }}
    >
      {/* Output Style Selector - matching iOS grid */}
      <div>
        <h3
          style={{
            fontSize: '0.85rem',
            fontWeight: 600,
            color: '#9a9ab5',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            marginBottom: '0.75rem',
          }}
        >
          Output Style
        </h3>
        <OutputStyleSelector selectedStyle={outputStyle} onStyleChange={handleStyleChange} />
      </div>

      {/* Auto-map button - matching iOS (Clear & Auto-Map) */}
      <div>
        <button
          onClick={async () => {
            // Clear current mapping first, then auto-map
            setOutputMapping({
              version: 1,
              style: outputStyle,
              slots: {},
            });
            await handleAutoMap();
          }}
          disabled={isSaving || isAutoMapping || availableFields.length === 0}
          style={{
            width: '100%',
            padding: '0.75rem 1rem',
            background: isAutoMapping || availableFields.length === 0 ? 'rgba(0,255,65,0.2)' : 'rgba(0,255,65,0.1)',
            border: '1px solid rgba(0,255,65,0.3)',
            borderRadius: '8px',
            color: isAutoMapping || availableFields.length === 0 ? 'rgba(0,255,65,0.5)' : '#00ff41',
            fontSize: '0.85rem',
            fontWeight: 500,
            cursor: isSaving || isAutoMapping || availableFields.length === 0 ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
          }}
          onMouseEnter={(e) => {
            if (!isSaving && !isAutoMapping && availableFields.length > 0) {
              e.currentTarget.style.background = 'rgba(0,255,65,0.2)';
              e.currentTarget.style.borderColor = 'rgba(0,255,65,0.5)';
            }
          }}
          onMouseLeave={(e) => {
            if (!isSaving && !isAutoMapping && availableFields.length > 0) {
              e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
              e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
            }
          }}
        >
          <span style={{ fontSize: '1rem' }}>✨</span>
          {isAutoMapping ? 'Auto-mapping...' : 'Clear & Auto-Map'}
        </button>
      </div>

      {/* Field Mappings - organized in sections like iOS */}
      <div>

        {isLoadingFields ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
            Loading available fields...
          </div>
        ) : availableFields.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>⚠️</div>
            <p style={{ fontWeight: 600, marginBottom: '0.25rem' }}>No fields available</p>
            <p style={{ fontSize: '0.85rem' }}>
              Run your prophecy at least once to detect available output fields.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Content section - matching iOS (Headline, Preview, Full Content) */}
            <div
              style={{
                background: 'rgba(0,0,0,0.2)',
                borderRadius: '12px',
                padding: '1rem',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: '#9a9ab5',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: '0.75rem',
                }}
              >
                Content
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {/* Headline */}
                {universalSlots.find(s => s.id === 'headline') && (
                  <SlotMappingRow
                    slot={universalSlots.find(s => s.id === 'headline')!}
                    currentMapping={getCurrentMapping(universalSlots.find(s => s.id === 'headline')!)}
                    availableFields={availableFields}
                    onChange={(mapping) => handleSlotMappingChange(universalSlots.find(s => s.id === 'headline')!, mapping)}
                  />
                )}
                {/* Preview */}
                {contentSlots.find(s => s.id === 'preview') && (
                  <SlotMappingRow
                    slot={contentSlots.find(s => s.id === 'preview')!}
                    currentMapping={getCurrentMapping(contentSlots.find(s => s.id === 'preview')!)}
                    availableFields={availableFields}
                    onChange={(mapping) => handleSlotMappingChange(contentSlots.find(s => s.id === 'preview')!, mapping)}
                  />
                )}
                {/* Full Content */}
                {contentSlots.find(s => s.id === 'fullContent') && (
                  <SlotMappingRow
                    slot={contentSlots.find(s => s.id === 'fullContent')!}
                    currentMapping={getCurrentMapping(contentSlots.find(s => s.id === 'fullContent')!)}
                    availableFields={availableFields}
                    onChange={(mapping) => handleSlotMappingChange(contentSlots.find(s => s.id === 'fullContent')!, mapping)}
                  />
                )}
              </div>
            </div>

            {/* Items section - matching iOS (only if style supports items) */}
            {itemSlots.length > 0 && (['list', 'carousel', 'cards', 'grid', 'summary'].includes(outputStyle)) && (
              <div
                style={{
                  background: 'rgba(0,0,0,0.2)',
                  borderRadius: '12px',
                  padding: '1rem',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: '#9a9ab5',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    marginBottom: '0.75rem',
                  }}
                >
                  Items
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {itemSlots.map((slot) => (
                    <SlotMappingRow
                      key={slot.id}
                      slot={slot}
                      currentMapping={getCurrentMapping(slot)}
                      availableFields={availableFields}
                      onChange={(mapping) => handleSlotMappingChange(slot, mapping)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Stats section - matching iOS (only if style is stats) */}
            {statSlots.length > 0 && outputStyle === 'stats' && (
              <div
                style={{
                  background: 'rgba(0,0,0,0.2)',
                  borderRadius: '12px',
                  padding: '1rem',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: '#9a9ab5',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    marginBottom: '0.75rem',
                  }}
                >
                  Stats
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {statSlots.map((slot) => (
                    <SlotMappingRow
                      key={slot.id}
                      slot={slot}
                      currentMapping={getCurrentMapping(slot)}
                      availableFields={availableFields}
                      onChange={(mapping) => handleSlotMappingChange(slot, mapping)}
                    />
                  ))}
                </div>
              </div>
            )}
            
            {/* Images section - matching iOS (only if style supports images) */}
            {contentSlots.find(s => s.id === 'images') && (['text', 'carousel'].includes(outputStyle)) && (
              <div
                style={{
                  background: 'rgba(0,0,0,0.2)',
                  borderRadius: '12px',
                  padding: '1rem',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <div
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: '#9a9ab5',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    marginBottom: '0.75rem',
                  }}
                >
                  Images
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <SlotMappingRow
                    slot={contentSlots.find(s => s.id === 'images')!}
                    currentMapping={getCurrentMapping(contentSlots.find(s => s.id === 'images')!)}
                    availableFields={availableFields}
                    onChange={(mapping) => handleSlotMappingChange(contentSlots.find(s => s.id === 'images')!, mapping)}
                  />
                  
                  {/* Image position picker (for text style) - matching iOS */}
                  {outputStyle === 'text' && (
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.8rem',
                          fontWeight: 500,
                          color: '#9a9ab5',
                          marginBottom: '0.5rem',
                        }}
                      >
                        Position
                      </label>
                      <select
                        value={safeOutputMapping.imagePosition || 'top'}
                        onChange={(e) => {
                          const newPosition = e.target.value as 'top' | 'bottom';
                          setOutputMapping({
                            ...outputMapping,
                            slots: outputMapping?.slots || {},
                            imagePosition: newPosition,
                          });
                        }}
                        style={{
                          width: '100%',
                          padding: '0.75rem 1rem',
                          background: 'rgba(0,0,0,0.3)',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '8px',
                          color: '#f2f2ff',
                          fontSize: '0.9rem',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          outline: 'none',
                          fontFamily: 'inherit',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
                          e.currentTarget.style.background = 'rgba(0,0,0,0.4)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                          e.currentTarget.style.background = 'rgba(0,0,0,0.3)';
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
                          e.currentTarget.style.boxShadow = '0 0 0 2px rgba(0,255,65,0.1)';
                        }}
                        onBlur={(e) => {
                          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                          e.currentTarget.style.boxShadow = 'none';
                        }}
                      >
                        <option value="top">Top</option>
                        <option value="bottom">Bottom</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Save Button */}
      <button
        onClick={handleSave}
        disabled={isSaving}
        style={{
          padding: '0.75rem 1.25rem',
          background: isSaving ? 'rgba(0,255,65,0.3)' : '#00ff41',
          border: 'none',
          borderRadius: '8px',
          color: '#050505',
          fontSize: '0.9rem',
          fontWeight: 600,
          cursor: isSaving ? 'not-allowed' : 'pointer',
          transition: 'all 0.2s ease',
          marginTop: 'auto',
        }}
        onMouseEnter={(e) => {
          if (!isSaving) {
            e.currentTarget.style.background = '#39ff14';
          }
        }}
        onMouseLeave={(e) => {
          if (!isSaving) {
            e.currentTarget.style.background = '#00ff41';
          }
        }}
      >
        {isSaving ? 'Saving...' : 'Save Mapping'}
      </button>

    </div>
  );
};
