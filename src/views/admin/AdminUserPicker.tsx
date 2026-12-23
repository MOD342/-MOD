import React, { useMemo, useState } from 'react';
import { Search, User as UserIcon, X, Check } from 'lucide-react';

interface AdminUserPickerProps {
  users: any[];
  value: string;
  onChange: (value: string, user?: any | null) => void;
  mode?: 'uid' | 'email';
  placeholder?: string;
  label?: string;
  excludeUids?: Set<string>;
}

export const AdminUserPicker: React.FC<AdminUserPickerProps> = ({
  users,
  value,
  onChange,
  mode = 'uid',
  placeholder,
  label,
  excludeUids,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const selectedUser = useMemo(() => {
    const clean = (value || '').trim().toLowerCase().replace(/^@/, '');
    if (!clean) return null;
    return (
      users.find((u) => {
        const uid = String(u.uid || u.id || '').toLowerCase();
        const uname = String(u.username || '').toLowerCase().replace(/^@/, '');
        const email = String(u.email || '').toLowerCase();
        if (mode === 'email') return email && email === clean;
        return uid === clean || (uname && uname === clean) || (email && email === clean);
      }) || null
    );
  }, [users, value, mode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    const pool = users.filter((u) => {
      const uid = String(u.uid || u.id || '');
      if (excludeUids && uid && excludeUids.has(uid)) return false;
      if (mode === 'email' && !String(u.email || '').trim()) return false;
      if (!q) return true;
      return (
        String(u.displayName || '').toLowerCase().includes(q) ||
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        uid.toLowerCase().includes(q)
      );
    });
    return pool.slice(0, 12);
  }, [users, query, mode, excludeUids]);

  const handleSelect = (u: any) => {
    const targetVal =
      mode === 'email' ? String(u.email || '').trim() : String(u.uid || u.id || '').trim();
    onChange(targetVal, u);
    setQuery('');
    setOpen(false);
  };

  return (
    <div className="space-y-2 relative">
      {label && (
        <label className="block text-[11px] text-zinc-400 font-bold">{label}</label>
      )}

      {selectedUser && (
        <div className="flex items-center justify-between gap-2 bg-zinc-900 border border-emerald-500/35 rounded-xl px-3 py-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedUser.photoURL || selectedUser.avatarUrl ? (
              <img
                src={selectedUser.photoURL || selectedUser.avatarUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 bg-zinc-950"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center shrink-0">
                <UserIcon size={14} className="text-zinc-400" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-black text-white truncate flex items-center gap-1.5">
                <Check size={12} className="text-emerald-400 shrink-0" />
                <span>{selectedUser.displayName || selectedUser.username || 'عضو'}</span>
              </div>
              <div className="text-[10px] text-zinc-400 truncate font-mono" dir="ltr">
                {mode === 'email'
                  ? selectedUser.email
                  : `${selectedUser.username ? `@${String(selectedUser.username).replace(/^@/, '')} • ` : ''}${String(selectedUser.uid || selectedUser.id || '').slice(0, 14)}`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange('', null)}
            aria-label="إلغاء تحديد العضو"
            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 cursor-pointer transition"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <div className="relative">
        <Search
          size={14}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
        />
        <input
          type="text"
          value={open ? query : value}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            const next = e.target.value;
            setOpen(true);
            setQuery(next);
            onChange(next, null);
          }}
          placeholder={
            placeholder ||
            (mode === 'email'
              ? 'ابحث باسم العضو أو أدخل البريد الإلكتروني...'
              : 'ابحث باسم العضو أو @username أو البريد أو UID...')
          }
          className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-[#FF1744]"
        />
        {open && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-zinc-400 hover:text-white px-2 py-1 rounded-lg bg-zinc-900 cursor-pointer"
          >
            إغلاق
          </button>
        )}
      </div>

      {open && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl max-h-56 overflow-y-auto divide-y divide-zinc-800/70 shadow-2xl z-30">
          {filtered.length === 0 ? (
            <div className="py-5 px-3 text-center text-xs text-zinc-500 font-bold">
              {users.length === 0
                ? 'لا توجد قائمة أعضاء محمّلة حالياً — يمكنك لصق المعرّف يدوياً'
                : 'لا توجد نتائج مطابقة لبحثك'}
            </div>
          ) : (
            filtered.map((u, idx) => {
              const uid = String(u.uid || u.id || idx);
              const name = u.displayName || u.username || 'عضو';
              const avatar = u.photoURL || u.avatarUrl || '';
              return (
                <button
                  key={`picker-${uid}-${idx}`}
                  type="button"
                  onClick={() => handleSelect(u)}
                  className="w-full text-right p-2.5 hover:bg-zinc-900 flex items-center justify-between gap-2.5 cursor-pointer transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {avatar ? (
                      <img
                        src={avatar}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover shrink-0 bg-zinc-900"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center shrink-0">
                        <UserIcon size={13} className="text-zinc-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{name}</div>
                      <div className="text-[10px] text-zinc-400 truncate font-mono" dir="ltr">
                        {u.username ? `@${String(u.username).replace(/^@/, '')}` : ''}
                        {u.username && u.email ? ' • ' : ''}
                        {u.email || (!u.username ? uid.slice(0, 14) : '')}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-black text-zinc-400 shrink-0 tabular-nums">
                    Lv {u.level || 1}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
