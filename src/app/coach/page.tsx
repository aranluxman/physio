'use client';

import { useEffect, useState } from 'react';
import { CoachChat } from '@/components/CoachChat';
import { NotesPanel } from '@/components/NotesPanel';
import { Segmented } from '@/components/ui/Controls';

type Tab = 'chat' | 'notes';

export default function CoachPage() {
  const [tab, setTab] = useState<Tab>('chat');
  // Read after mount: the page is prerendered, and links here can ask for notes.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'notes') setTab('notes');
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="page-title">Coach</h1>
      <Segmented
        label="Coach or notes"
        value={tab}
        options={[
          { value: 'chat', label: 'Chat' },
          { value: 'notes', label: 'Physio notes' },
        ]}
        onChange={setTab}
      />
      {/* Kept mounted, so a half-typed message survives a look at the notes. */}
      <div hidden={tab !== 'chat'}>
        <CoachChat />
      </div>
      {tab === 'notes' && <NotesPanel />}
    </div>
  );
}
