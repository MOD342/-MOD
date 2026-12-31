import React, { useEffect, useState } from 'react';
import { AtSign, Loader2 } from 'lucide-react';
import {
  searchMentionUsers,
  type MentionUserCandidate,
} from '../services/mentionsService';

interface MentionAutocompletePopupProps {
  queryText: string | null;
  excludeUid?: string;
  onSelect: (user: MentionUserCandidate) => void;
  positionClassName?: string;
}

export default function MentionAutocompletePopup({
  queryText,
  excludeUid,
  onSelect,
  positionClassName = 'bottom-full mb-1.5 right-0 left-0',
}: MentionAutocompletePopupProps) {
  const [items, setItems] = useState<MentionUserCandidate[]>([]);
  const [loading, setLoading] = useState(false);

  const isOpen = queryText !== null;

  useEffect(() => {
    if (queryText === null) {
      setItems([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      searchMentionUsers(queryText, { excludeUid, maxResults: 6 })
        .then((res) => {
          if (!cancelled) setItems(res);
        })
        .catch(() => {
          if (!cancelled) setItems([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [queryText, excludeUid]);

  if (!isOpen) return null;

  return (
    <div
      className={`absolute ${positionClassName} z-50 bg-app-surface border border-white/10 rounded-2xl shadow-2xl overflow-hidden max-h-56 overflow-y-auto`}
      dir="rtl"
    >
      <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between text-[11px] font-bold text-neutral-400">
        <span className="inline-flex items-center gap-1">
          <AtSign size={12} className="text-purple-400" />
          إشارة إلى عضو
        </span>
        {loading && <Loader2 size={12} className="animate-spin text-purple-400" />}
      </div>

      {!loading && items.length === 0 ? (
        <div className="px-3 py-3 text-center text-xs font-bold text-neutral-400">
          لا يوجد أعضاء مطابقون
        </div>
      ) : (
        <div className="divide-y divide-white/5">
          {items.map((u) => (
            <button
              key={u.uid}
              type="button"
              onMouseDown={(e) => {
                // Prevent textarea/input blur before click fires
                e.preventDefault();
                onSelect(u);
              }}
              className="w-full px-3 py-2 flex items-center gap-2.5 text-right hover:bg-app-surface-2 transition cursor-pointer"
            >
              {u.photoURL ? (
                <img
                  src={u.photoURL}
                  alt={u.displayName}
                  className="w-7 h-7 rounded-full object-cover shrink-0 bg-neutral-900"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-purple-600/20 text-purple-400 text-xs font-black flex items-center justify-center shrink-0">
                  {u.displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-white truncate">{u.displayName}</p>
                <p className="text-[10px] font-bold text-neutral-400 truncate" dir="ltr">
                  @{u.handle}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
