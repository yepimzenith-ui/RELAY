import React, { useMemo, useState } from 'react';
import { Clock, Search, Sparkles, X } from 'lucide-react';
import emojiGroupsRaw from 'unicode-emoji-json/data-by-group.json';
import type { CustomAsset } from '../types';

interface UnicodeEmojiEntry {
  emoji: string;
  skin_tone_support: boolean;
  name: string;
  slug: string;
}

interface UnicodeEmojiGroup {
  name: string;
  slug: string;
  emojis: UnicodeEmojiEntry[];
}

const EMOJI_GROUPS = emojiGroupsRaw as UnicodeEmojiGroup[];

const SKIN_TONES = [
  { id: '', label: 'Default', swatch: '✋' },
  { id: '🏻', label: 'Light', swatch: '✋🏻' },
  { id: '🏼', label: 'Medium-Light', swatch: '✋🏼' },
  { id: '🏽', label: 'Medium', swatch: '✋🏽' },
  { id: '🏾', label: 'Medium-Dark', swatch: '✋🏾' },
  { id: '🏿', label: 'Dark', swatch: '✋🏿' },
];

const GROUP_ICONS: Record<string, string> = {
  smileys_emotion: '😀',
  people_body: '👋',
  animals_nature: '🌿',
  food_drink: '🍕',
  travel_places: '🌍',
  activities: '🎮',
  objects: '💡',
  symbols: '✨',
  flags: '🏳️',
};

const DEFAULT_RECENT = ['👍', '❤️', '🔥', '🚀', '😂', '🎉', '👀', '✅', '🌍', '⚡', '🎧', '🙌'];

export function applySkinTone(emoji: string, tone: string, supportsTone: boolean): string {
  if (!tone || !supportsTone) return emoji;
  const zwjIdx = emoji.indexOf('\u200d');
  if (zwjIdx !== -1) {
    const head = emoji.slice(0, zwjIdx).replace(/\ufe0f$/, '');
    return `${head}${tone}${emoji.slice(zwjIdx)}`;
  }
  return `${emoji.replace(/\ufe0f$/, '')}${tone}`;
}

export function searchShortcodeEmojis(
  query: string,
  customEmojis: CustomAsset[]
): { value: string; label: string; shortcode: string; isImage?: boolean }[] {
  const clean = query.toLowerCase().replace(/^:/, '').trim();
  if (!clean) return [];

  const customMatches = customEmojis
    .filter(
      (ce) =>
        ce.shortcode.toLowerCase().includes(clean) ||
        ce.name.toLowerCase().includes(clean)
    )
    .slice(0, 6)
    .map((ce) => ({
      value: ce.asset_url.startsWith('/api/uploads/') ? ce.shortcode : ce.asset_url,
      label: ce.name,
      shortcode: ce.shortcode,
      isImage: ce.asset_url.startsWith('/api/uploads/'),
    }));

  const unicodeMatches: { value: string; label: string; shortcode: string }[] = [];
  for (const grp of EMOJI_GROUPS) {
    for (const item of grp.emojis) {
      if (item.slug.includes(clean) || item.name.includes(clean)) {
        unicodeMatches.push({
          value: item.emoji,
          label: item.name,
          shortcode: `:${item.slug}:`,
        });
        if (unicodeMatches.length >= 10) break;
      }
    }
    if (unicodeMatches.length >= 10) break;
  }

  return [...customMatches, ...unicodeMatches].slice(0, 10);
}

export function EmojiPicker({
  customEmojis,
  recentEmojis,
  onSelect,
  onClose,
  compact = false,
}: {
  customEmojis: CustomAsset[];
  recentEmojis?: string[];
  onSelect: (emojiValue: string) => void;
  onClose: () => void;
  compact?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [skinTone, setSkinTone] = useState('');
  const [activeGroup, setActiveGroup] = useState<string>('recent');

  const recentList = recentEmojis && recentEmojis.length > 0 ? recentEmojis : DEFAULT_RECENT;
  const q = search.toLowerCase().replace(/:/g, '').trim();

  const searchResults = useMemo(() => {
    if (!q) return null;
    const out: { key: string; value: string; label: string; isImage?: boolean }[] = [];
    for (const ce of customEmojis) {
      if (ce.name.toLowerCase().includes(q) || ce.shortcode.toLowerCase().includes(q)) {
        out.push({
          key: `c-${ce.id}`,
          value: ce.asset_url.startsWith('/api/uploads/') ? ce.shortcode : ce.asset_url,
          label: `${ce.name} (${ce.shortcode})`,
          isImage: ce.asset_url.startsWith('/api/uploads/'),
        });
      }
    }
    for (const grp of EMOJI_GROUPS) {
      for (const item of grp.emojis) {
        if (item.name.includes(q) || item.slug.includes(q)) {
          const val = applySkinTone(item.emoji, skinTone, item.skin_tone_support);
          out.push({ key: item.slug, value: val, label: `${item.name} (:${item.slug}:)` });
          if (out.length >= 96) return out;
        }
      }
    }
    return out;
  }, [q, customEmojis, skinTone]);

  const currentUnicodeGroup = useMemo(
    () => EMOJI_GROUPS.find((g) => g.slug === activeGroup) || EMOJI_GROUPS[0],
    [activeGroup]
  );

  return (
    <div
      className={`${compact ? 'w-72' : 'w-80 sm:w-96'} rounded-xl border border-white/10 bg-[#131722] shadow-2xl overflow-hidden flex flex-col`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header & Search */}
      <div className="border-b border-white/10 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              autoFocus
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search emoji or :shortcode:..."
              className="w-full rounded-lg border border-white/10 bg-[#090B10] pl-8 pr-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close emoji picker"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Skin Tone Selector */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Skin tone</span>
          <div className="flex items-center gap-1">
            {SKIN_TONES.map((st) => (
              <button
                key={st.id || 'default'}
                type="button"
                title={st.label}
                onClick={() => setSkinTone(st.id)}
                className={`rounded-md px-1.5 py-0.5 text-sm transition-colors ${
                  skinTone === st.id ? 'bg-blue-600/30 ring-1 ring-blue-500' : 'hover:bg-white/10'
                }`}
              >
                {st.swatch}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      {!q && (
        <div className="flex items-center gap-0.5 overflow-x-auto border-b border-white/10 bg-[#0D1018] px-2 py-1">
          <button
            type="button"
            title="Recently Used"
            onClick={() => setActiveGroup('recent')}
            className={`rounded-md p-1.5 text-xs shrink-0 ${
              activeGroup === 'recent' ? 'bg-blue-600/25 text-blue-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Relay Boost Custom Emojis"
            onClick={() => setActiveGroup('custom')}
            className={`rounded-md p-1.5 text-xs shrink-0 ${
              activeGroup === 'custom' ? 'bg-sky-500/25 text-sky-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
          {EMOJI_GROUPS.map((g) => (
            <button
              key={g.slug}
              type="button"
              title={g.name}
              onClick={() => setActiveGroup(g.slug)}
              className={`rounded-md px-1.5 py-1 text-sm shrink-0 ${
                activeGroup === g.slug ? 'bg-blue-600/25' : 'opacity-75 hover:opacity-100 hover:bg-white/5'
              }`}
            >
              {GROUP_ICONS[g.slug] || '🙂'}
            </button>
          ))}
        </div>
      )}

      {/* Emoji Grid */}
      <div className={`${compact ? 'h-52' : 'h-64'} overflow-y-auto p-2.5`}>
        {searchResults ? (
          searchResults.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No emojis match "{search}".</div>
          ) : (
            <div className="grid grid-cols-8 gap-1">
              {searchResults.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  onClick={() => onSelect(item.value)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-white/10"
                >
                  {item.isImage ? (
                    <img src={customEmojis.find((c) => c.shortcode === item.value)?.asset_url} alt={item.label} className="w-5 h-5 object-contain" />
                  ) : (
                    item.value
                  )}
                </button>
              ))}
            </div>
          )
        ) : activeGroup === 'recent' ? (
          <div className="space-y-3">
            <div>
              <div className="text-[11px] font-medium text-slate-400 mb-1.5">Recently Used</div>
              <div className="grid grid-cols-8 gap-1">
                {recentList.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => onSelect(em)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-white/10"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
            {customEmojis.length > 0 && (
              <div>
                <div className="text-[11px] font-medium text-sky-300 mb-1.5">Relay Boost Custom</div>
                <div className="grid grid-cols-8 gap-1">
                  {customEmojis.map((ce) => (
                    <button
                      key={ce.id}
                      type="button"
                      title={`${ce.name} (${ce.shortcode})`}
                      onClick={() => onSelect(ce.asset_url.startsWith('/api/uploads/') ? ce.shortcode : ce.asset_url)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-white/10"
                    >
                      {ce.asset_url.startsWith('/api/uploads/') ? (
                        <img src={ce.asset_url} alt={ce.name} className="w-5 h-5 object-contain" />
                      ) : (
                        ce.asset_url
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : activeGroup === 'custom' ? (
          customEmojis.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No custom emojis created yet. Add one in Relay Boost Studio.</div>
          ) : (
            <div className="grid grid-cols-8 gap-1">
              {customEmojis.map((ce) => (
                <button
                  key={ce.id}
                  type="button"
                  title={`${ce.name} (${ce.shortcode})`}
                  onClick={() => onSelect(ce.asset_url.startsWith('/api/uploads/') ? ce.shortcode : ce.asset_url)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-white/10"
                >
                  {ce.asset_url.startsWith('/api/uploads/') ? (
                    <img src={ce.asset_url} alt={ce.name} className="w-5 h-5 object-contain" />
                  ) : (
                    ce.asset_url
                  )}
                </button>
              ))}
            </div>
          )
        ) : (
          <div>
            <div className="text-[11px] font-medium text-slate-400 mb-1.5">{currentUnicodeGroup.name}</div>
            <div className="grid grid-cols-8 gap-1">
              {currentUnicodeGroup.emojis.map((item) => {
                const display = applySkinTone(item.emoji, skinTone, item.skin_tone_support);
                return (
                  <button
                    key={item.slug}
                    type="button"
                    title={`${item.name} (:${item.slug}:)`}
                    onClick={() => onSelect(display)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-white/10"
                  >
                    {display}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
