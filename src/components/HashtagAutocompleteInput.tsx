import React, { useEffect, useMemo, useState } from 'react';
import { Hash } from 'lucide-react';
import { fetchPopularHashtags, HashtagDocItem } from '../services/discoveryMetadataService';

interface HashtagAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export const HashtagAutocompleteInput: React.FC<HashtagAutocompleteInputProps> = ({
  value,
  onChange,
  placeholder = '#promo #mode #business',
  className = '',
}) => {
  const [popularTags, setPopularTags] = useState<HashtagDocItem[]>([]);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPopularHashtags(40).then((items) => {
      if (active) setPopularTags(items);
    });
    return () => {
      active = false;
    };
  }, []);

  const currentFragment = useMemo(() => {
    const match = value.match(/(?:^|\s)#([^\s#]*)$/);
    return match ? match[1].toLowerCase() : null;
  }, [value]);

  const suggestions = useMemo(() => {
    const existingSet = new Set(
      value
        .split(/[\s,]+/)
        .map((t) => t.replace(/^#+/, '').toLowerCase())
        .filter(Boolean)
    );

    return popularTags
      .filter((item) => !existingSet.has(item.tag.toLowerCase()))
      .filter((item) =>
        currentFragment === null || currentFragment === ''
          ? true
          : item.tag.toLowerCase().includes(currentFragment)
      )
      .slice(0, 8);
  }, [popularTags, value, currentFragment]);

  const insertHashtag = (tag: string) => {
    const clean = tag.replace(/^#+/, '').trim();
    if (!clean) return;
    if (/(?:^|\s)#([^\s#]*)$/.test(value)) {
      const next = value.replace(/#([^\s#]*)$/, `#${clean} `);
      onChange(next);
    } else {
      const trimmed = value.trim();
      onChange(trimmed ? `${trimmed} #${clean} ` : `#${clean} `);
    }
  };

  return (
    <div className="space-y-1.5 relative">
      <div className="relative">
        <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 180)}
          placeholder={placeholder}
          className={`w-full pl-8 pr-3.5 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white placeholder-zinc-500 outline-none focus:border-blue-500 ${className}`}
        />
      </div>

      {(focused || currentFragment !== null) && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {suggestions.map((item) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertHashtag(item.tag)}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-blue-500/60 text-[11px] font-semibold text-zinc-200 flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span className="text-blue-400">#</span>
              <span>{item.tag}</span>
              {item.count > 0 && (
                <span className="text-[10px] text-zinc-500">({item.count})</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
