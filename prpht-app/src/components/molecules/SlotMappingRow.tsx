'use client';

import { SlotDefinition, FieldMapping, AvailableField } from '@/lib/types/output-mapping';
import { FieldConcatenationEditor } from '@/components/molecules/FieldConcatenationEditor';

interface SlotMappingRowProps {
  slot: SlotDefinition;
  currentMapping: FieldMapping | null;
  availableFields: AvailableField[];
  onChange: (mapping: FieldMapping | null) => void;
}

export const SlotMappingRow = ({ slot, currentMapping, availableFields, onChange }: SlotMappingRowProps) => {
  const hasMapping = currentMapping !== null;
  
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        padding: '0.75rem',
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: '8px',
      }}
    >
      {/* Slot header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        {/* Slot icon */}
        <div
          style={{
            width: '32px',
            height: '32px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: hasMapping ? '#00ff41' : '#9a9ab5',
            fontSize: '1.1rem',
          }}
        >
          {/* Using emoji as icon placeholder - could use icon library later */}
          {slot.icon === 'character.textbox' && '📰'}
          {slot.icon === 'doc.text' && '📄'}
          {slot.icon === 'doc.plaintext' && '📝'}
          {slot.icon === 'photo' && '🖼️'}
          {slot.icon === 'textformat' && '✏️'}
          {slot.icon === 'text.below.photo' && '📋'}
          {slot.icon === 'square.grid.2x2' && '🔲'}
          {slot.icon === 'face.smiling' && '😊'}
          {slot.icon === 'number' && '🔢'}
          {slot.icon === 'tag' && '🏷️'}
          {slot.icon === 'arrow.up.arrow.down' && '↕️'}
          {!['character.textbox', 'doc.text', 'doc.plaintext', 'photo', 'textformat', 'text.below.photo', 'square.grid.2x2', 'face.smiling', 'number', 'tag', 'arrow.up.arrow.down'].includes(slot.icon) && '⚙️'}
        </div>

        {/* Slot info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span
              style={{
                fontSize: '0.85rem',
                fontWeight: 600,
                color: '#f2f2ff',
              }}
            >
              {slot.label}
            </span>
            {slot.isRequired && (
              <span
                style={{
                  fontSize: '0.65rem',
                  color: '#fff',
                  background: '#ff6b00',
                  padding: '0.15rem 0.4rem',
                  borderRadius: '4px',
                  fontWeight: 600,
                }}
              >
                Required
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Field Concatenation Editor */}
      <FieldConcatenationEditor
        value={currentMapping}
        availableFields={availableFields}
        onChange={onChange}
        placeholder={`Type text or @ to add fields... (e.g., "@firstName - @lastName")`}
        slotFieldType={slot.fieldType}
      />
    </div>
  );
};
