import React, { useState, useRef } from 'react';
import { Search as SearchIcon, X } from 'lucide-react';

interface SearchBarProps {
  onSearch: (query: string) => void;
  placeholder?: string;
}

export const SearchBar: React.FC<SearchBarProps> = ({ 
  onSearch, 
  placeholder = "Search for music videos..." 
}) => {
  const [query, setQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      onSearch(query.trim());
    }
  };

  const handleClear = () => {
    setQuery('');
    inputRef.current?.focus();
  };

  return (
    <form
      onSubmit={handleSubmit}
      onClick={(e) => {
        if ((e.target as HTMLElement)?.closest('button')) return;
        inputRef.current?.focus();
      }}
      className={`relative flex items-center glass-surface rounded-2xl overflow-hidden transition-colors duration-200 ${
        isFocused ? 'border-blue-200/60 shadow-[0_0_0_3px_rgba(118,153,255,0.16)]' : ''
      }`}
    >
      <div className="pl-3.5 pr-2 shrink-0">
        <SearchIcon className="w-5 h-5 text-blue-100/70" />
      </div>

      <input
        ref={inputRef}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholder={placeholder}
        className="flex-1 min-w-0 bg-transparent text-white placeholder-blue-100/50 py-3 pr-2 outline-none text-base sm:text-sm"
      />

      {query && (
        <button
          type="button"
          onClick={handleClear}
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center hover:opacity-75 transition-opacity shrink-0"
          aria-label="Clear search"
        >
          <X className="w-5 h-5 text-blue-100/70" />
        </button>
      )}
    </form>
  );
};
