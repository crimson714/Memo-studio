import React, { useState } from 'react';
import {
  FileText,
  Heart,
  LayoutList,
  LogIn,
  LogOut,
  Mic,
  Pin,
  Plus,
  X,
} from 'lucide-react';
import { FilterKind } from '../types/memo';
import { useBackButtonHandler } from '../utils/modalBackStack';
import { AppLogo } from './AppLogo';

export interface AccountInfo {
  isAuthenticated: boolean;
  displayName: string;
  subtitle: string;
  photoURL?: string | null;
}

interface SidebarProps {
  activeFilter: FilterKind;
  activeCollection: string | null;
  collections: string[];
  counts: {
    all: number;
    voice: number;
    written: number;
    pinned: number;
    favorites: number;
  };
  account: AccountInfo;
  onSelectFilter: (filter: FilterKind) => void;
  onSelectCollection: (collection: string) => void;
  onAddCollection: (name: string) => void;
  onSignOut: () => void;
  onRequestLogin: () => void;
  onOpenPrivacyPolicy: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const COLLECTION_DOT_COLORS = ['#d68ba5', '#8fa8a7', '#d99e75', '#9c96c9'];

export function Sidebar({
  activeFilter,
  activeCollection,
  collections,
  counts,
  account,
  onSelectFilter,
  onSelectCollection,
  onAddCollection,
  onSignOut,
  onRequestLogin,
  onOpenPrivacyPolicy,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [addingCollection, setAddingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');

  useBackButtonHandler(mobileOpen, () => {
    onCloseMobile();
    return true;
  });

  const navItems: {
    key: FilterKind;
    label: string;
    count: number;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'all',
      label: 'All memos',
      count: counts.all,
      icon: <LayoutList className="w-4 h-4" />,
    },
    {
      key: 'voice',
      label: 'Voice',
      count: counts.voice,
      icon: <Mic className="w-4 h-4" />,
    },
    {
      key: 'written',
      label: 'Written',
      count: counts.written,
      icon: <FileText className="w-4 h-4" />,
    },
    {
      key: 'pinned',
      label: 'Pinned',
      count: counts.pinned,
      icon: <Pin className="w-4 h-4" />,
    },
    {
      key: 'favorites',
      label: 'Favorites',
      count: counts.favorites,
      icon: <Heart className="w-4 h-4" />,
    },
  ];

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCollectionName.trim();
    if (!trimmed) return;
    onAddCollection(trimmed);
    setNewCollectionName('');
    setAddingCollection(false);
  };

  const initial = account.displayName.trim().charAt(0).toUpperCase() || 'M';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#fbf3f4] dark:bg-[#272127] border-r border-[#eadde1] dark:border-[#42353e] px-5 pt-7 pb-5">
      {/* Brand Lockup */}
      <div className="flex items-center justify-between mb-12 px-1">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectFilter('all');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-[#201a1d] dark:text-[#f6eaf0] text-[19px] font-extrabold tracking-[-0.8px] whitespace-nowrap shrink-0"
        >
          <AppLogo size={34} />
          <span>
            memo<span className="font-normal text-[#9d858e]">studio</span>
          </span>
        </a>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="md:hidden p-2 rounded-lg text-[#71646a] dark:text-[#c1aeb8] hover:bg-[#f1dce3] dark:hover:bg-[#49333f] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* WORKSPACE Nav */}
      <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase px-2.5 mb-3">
        Workspace
      </div>
      <nav aria-label="Workspace filters" className="space-y-0.5">
        {navItems.map((item) => {
          const isActive = !activeCollection && activeFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onSelectFilter(item.key);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                isActive
                  ? 'bg-[#f1dce3] dark:bg-[#49333f] text-[#3b2931] dark:text-[#f6eaf0]'
                  : 'text-[#71646a] dark:text-[#c1aeb8] hover:bg-[#f1dce3]/60 dark:hover:bg-[#49333f]/60 hover:text-[#3b2931] dark:hover:text-[#f6eaf0]'
              }`}
            >
              <span className="shrink-0 opacity-85">{item.icon}</span>
              <span className="truncate">{item.label}</span>
              <span className="ml-auto font-mono text-[11px] text-[#b09ca4]">
                {item.count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* COLLECTIONS Nav */}
      <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase px-2.5 mt-9 mb-3">
        Collections
      </div>
      <div className="space-y-1 overflow-y-auto">
        {collections.map((col, idx) => {
          const isActive = activeCollection === col;
          const dotColor =
            COLLECTION_DOT_COLORS[idx % COLLECTION_DOT_COLORS.length];
          return (
            <button
              key={col}
              type="button"
              onClick={() => {
                onSelectCollection(col);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[8px] text-[13px] text-left transition-colors cursor-pointer min-h-[38px] ${
                isActive
                  ? 'bg-[#f3e7ea] dark:bg-[#49333f] text-[#33252b] dark:text-[#f6eaf0] font-semibold'
                  : 'text-[#766870] dark:text-[#c1aeb8] hover:bg-[#f3e7ea]/60 dark:hover:bg-[#49333f]/50 hover:text-[#33252b] dark:hover:text-[#f6eaf0]'
              }`}
            >
              <span
                style={{ backgroundColor: dotColor }}
                className="w-2 h-2 rounded-[3px] shrink-0"
              />
              <span className="truncate">{col}</span>
            </button>
          );
        })}
      </div>

      {/* Add Collection */}
      {addingCollection ? (
        <form onSubmit={handleCreateCollection} className="mt-3 space-y-2 px-1">
          <input
            type="text"
            value={newCollectionName}
            onChange={(e) => setNewCollectionName(e.target.value)}
            placeholder="Collection name..."
            autoFocus
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#302830] border border-[#eadde1] dark:border-[#51424d] text-[#201a1d] dark:text-[#f5eaf0] focus:outline-none focus:border-[#d18aa3]"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAddingCollection(false);
                setNewCollectionName('');
              }}
              className="px-2 py-1 text-[11px] text-[#8c7c83] hover:text-[#201a1d] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-2.5 py-1 rounded-md bg-[#282128] text-white text-[11px] font-medium cursor-pointer"
            >
              Add
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setAddingCollection(true)}
          className="mt-3 px-2.5 py-1.5 inline-flex items-center gap-1.5 text-left text-xs text-[#a18e96] hover:text-[#3b2931] dark:hover:text-[#f6eaf0] transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New collection</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          onOpenPrivacyPolicy();
          onCloseMobile();
        }}
        className="mt-2 px-2.5 py-1 text-left text-[11px] font-mono uppercase tracking-[1px] text-[#a28f97] hover:text-[#3b2931] dark:hover:text-[#f6eaf0] transition-colors cursor-pointer"
      >
        Privacy Policy ↗
      </button>

      {/* Bottom Profile & Auth Action */}
      <div className="mt-auto pt-4 border-t border-[#eadde1] dark:border-[#42353e] flex items-center gap-2.5 text-[11px]">
        {account.photoURL ? (
          <img
            src={account.photoURL}
            alt={account.displayName}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-full object-cover shrink-0"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-[#e8c0cf] text-[#694657] flex items-center justify-center font-bold shrink-0">
            {initial}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <strong className="block text-[#201a1d] dark:text-[#f5eaf0] truncate">
            {account.displayName}
          </strong>
          <small className="block text-[#a28f97] truncate">
            {account.subtitle}
          </small>
        </div>
        {account.isAuthenticated ? (
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-md text-[#a28f97] hover:bg-[#f1dce3] dark:hover:bg-[#49333f] hover:text-[#5b3d4a] dark:hover:text-[#f6eaf0] cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onRequestLogin();
              onCloseMobile();
            }}
            title="Sign in"
            aria-label="Sign in"
            className="p-1.5 rounded-md text-[#a28f97] hover:bg-[#f1dce3] dark:hover:bg-[#49333f] hover:text-[#5b3d4a] dark:hover:text-[#f6eaf0] cursor-pointer shrink-0"
          >
            <LogIn className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block w-[250px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-[#251b21]/55 backdrop-blur-xs flex"
          onClick={onCloseMobile}
        >
          <div
            className="w-[270px] max-w-[82vw] h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
