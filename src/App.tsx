import { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signOut,
  User,
} from 'firebase/auth';
import {
  ArrowUpDown,
  Download,
  KeyRound,
  Layers,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AppLogo } from './components/AppLogo';
import { AuthActionModal } from './components/AuthActionModal';
import { AuthScreen, VerificationScreen } from './components/AuthScreen';
import { DeleteAccountModal } from './components/DeleteAccountModal';
import { GridView } from './components/GridView';
import { MemoModal } from './components/MemoModal';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { AccountInfo, Sidebar } from './components/Sidebar';
import { StackView } from './components/StackView';
import { DEFAULT_COLLECTIONS, INITIAL_MEMOS } from './data/initialMemos';
import { auth } from './firebase';
import {
  addAttachmentToFirestore,
  deleteMemoFromFirestore,
  ensureUserWorkspace,
  removeAttachmentFromFirestore,
  saveMemoToFirestore,
  saveUserCollections,
  subscribeMemoAttachments,
  subscribeUserMemos,
  subscribeUserWorkspace,
  toggleMemoFlagInFirestore,
} from './services/memoStore';
import { FilterKind, Memo, MemoAttachment, ViewMode } from './types/memo';
import { sortMemos } from './utils/formatters';
import { useBackButtonHandler } from './utils/modalBackStack';

const STORAGE_MEMOS_KEY = 'memostudio_memos_v2';
const STORAGE_COLLECTIONS_KEY = 'memostudio_collections_v2';
const STORAGE_VIEW_KEY = 'memostudio_view_v2';
const STORAGE_DARK_KEY = 'memostudio_dark_v2';
const STORAGE_LOCAL_MODE_KEY = 'memostudio_local_mode_v1';

function loadLocalMemos(): Memo[] {
  try {
    const raw = localStorage.getItem(STORAGE_MEMOS_KEY);
    if (!raw) return INITIAL_MEMOS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return INITIAL_MEMOS;
}

function loadLocalCollections(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_COLLECTIONS_KEY);
    if (!raw) return DEFAULT_COLLECTIONS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return DEFAULT_COLLECTIONS;
}

function loadViewMode(): ViewMode {
  try {
    const raw = localStorage.getItem(STORAGE_VIEW_KEY);
    if (raw === 'grid' || raw === 'stack') return raw;
  } catch {
    // ignore
  }
  return 'grid';
}

export default function App() {
  // Auth gate state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authTick, setAuthTick] = useState(0);
  const [localGuestMode, setLocalGuestMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_LOCAL_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [resetSentMsg, setResetSentMsg] = useState<string | null>(null);

  // Workspace data
  const [localMemos, setLocalMemos] = useState<Memo[]>(loadLocalMemos);
  const [cloudMemos, setCloudMemos] = useState<Memo[]>([]);
  const [attachmentsByMemoId, setAttachmentsByMemoId] = useState<
    Record<string, MemoAttachment[]>
  >({});

  const [collections, setCollections] = useState<string[]>(loadLocalCollections);
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode);
  const [activeFilter, setActiveFilter] = useState<FilterKind>('all');
  const [activeCollection, setActiveCollection] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newestFirst, setNewestFirst] = useState(true);
  const [expandedStackId, setExpandedStackId] = useState<string | null>('memo-001');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Profile popover
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_DARK_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMemoId, setEditingMemoId] = useState<string | null>(null);
  const [modalInitialMode, setModalInitialMode] = useState<'view' | 'edit'>('edit');
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);

  // Action code URL parameters (verifyEmail or resetPassword links)
  const [urlActionCode, setUrlActionCode] = useState<string | null>(null);
  const [urlActionMode, setUrlActionMode] = useState<'verifyEmail' | 'resetPassword' | null>(null);
  const [urlActionModalOpen, setUrlActionModalOpen] = useState(false);

  useEffect(() => {
    const consumePendingAction = (mode?: string | null, oobCode?: string | null) => {
      if (oobCode && (mode === 'verifyEmail' || mode === 'resetPassword')) {
        setUrlActionMode(mode);
        setUrlActionCode(oobCode);
        setUrlActionModalOpen(true);
      }
    };

    try {
      const pendingWin = window as unknown as {
        __MEMOSTUDIO_PENDING_AUTH__?: { mode?: string; oobCode?: string };
      };
      if (pendingWin.__MEMOSTUDIO_PENDING_AUTH__) {
        const pending = pendingWin.__MEMOSTUDIO_PENDING_AUTH__;
        delete pendingWin.__MEMOSTUDIO_PENDING_AUTH__;
        consumePendingAction(pending.mode, pending.oobCode);
      }

      const search = window.location.search;
      const hash = window.location.hash;
      const searchPart = search || (hash.includes('?') ? hash.split('?')[1] : hash.replace(/^#/, ''));
      const params = new URLSearchParams(searchPart);
      consumePendingAction(params.get('mode'), params.get('oobCode'));
    } catch {
      // ignore
    }

    const onNativeAuthAction = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: string; oobCode?: string }>).detail;
      const pendingWin = window as unknown as {
        __MEMOSTUDIO_PENDING_AUTH__?: { mode?: string; oobCode?: string };
      };
      if (pendingWin.__MEMOSTUDIO_PENDING_AUTH__) {
        delete pendingWin.__MEMOSTUDIO_PENDING_AUTH__;
      }
      consumePendingAction(detail?.mode, detail?.oobCode);
    };

    window.addEventListener('memostudio:auth-action', onNativeAuthAction);
    return () => {
      window.removeEventListener('memostudio:auth-action', onNativeAuthAction);
    };
  }, []);

  const isCloudVerifiedUser = Boolean(firebaseUser && firebaseUser.emailVerified);

  // Subscribe to Firebase Auth with a safety timeout so preview never gets stuck
  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      setAuthReady(true);
    }, 1200);

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      clearTimeout(fallbackTimer);
      setFirebaseUser(user);
      setAuthReady(true);
      setResetSentMsg(null);
      setSyncNotice(null);
      if (user) {
        setLocalGuestMode(false);
        try {
          localStorage.removeItem(STORAGE_LOCAL_MODE_KEY);
        } catch {
          // ignore
        }
      } else {
        setCloudMemos([]);
        setAttachmentsByMemoId({});
      }
    });
    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  // Load Firestore workspace & subscribe in real time to collections + memos across devices
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified) return;

    let cancelled = false;
    let unsubscribeWorkspace: (() => void) | undefined;
    let unsubscribeMemos: (() => void) | undefined;

    const initCloud = async () => {
      setWorkspaceLoading(true);
      setSyncNotice(null);
      try {
        const userCollections = await ensureUserWorkspace(firebaseUser);
        if (cancelled) return;
        setCollections(userCollections);

        unsubscribeWorkspace = subscribeUserWorkspace(
          firebaseUser.uid,
          (nextCollections) => {
            setCollections(nextCollections);
          },
          () => {
            setSyncNotice('Could not refresh collections from the cloud.');
          }
        );

        unsubscribeMemos = subscribeUserMemos(
          firebaseUser.uid,
          (nextMemos) => {
            setCloudMemos(nextMemos);
          },
          () => {
            setSyncNotice(
              'Cloud sync ran into an issue. Your local changes will sync when reconnected.'
            );
          }
        );
      } catch {
        if (!cancelled) {
          setSyncNotice(
            'Unable to connect to your cloud archive right now. Please check your connection.'
          );
        }
      } finally {
        if (!cancelled) {
          setWorkspaceLoading(false);
        }
      }
    };

    void initCloud();

    return () => {
      cancelled = true;
      if (unsubscribeWorkspace) unsubscribeWorkspace();
      if (unsubscribeMemos) unsubscribeMemos();
    };
  }, [authReady, firebaseUser, authTick]);

  // Live-sync attachments for the currently open modal memo or expanded stack folder
  const activeAttachmentMemoId = useMemo(() => {
    if (modalOpen && editingMemoId) return editingMemoId;
    if (viewMode === 'stack' && expandedStackId) return expandedStackId;
    return null;
  }, [modalOpen, editingMemoId, viewMode, expandedStackId]);

  useEffect(() => {
    if (!isCloudVerifiedUser || !firebaseUser || !activeAttachmentMemoId) return;

    const unsubscribe = subscribeMemoAttachments(
      firebaseUser.uid,
      activeAttachmentMemoId,
      (atts) => {
        setAttachmentsByMemoId((prev) => ({
          ...prev,
          [activeAttachmentMemoId]: atts,
        }));
      },
      () => {
        // Keep existing cached attachments if offline
      }
    );

    return unsubscribe;
  }, [isCloudVerifiedUser, firebaseUser, activeAttachmentMemoId]);

  // Close profile menu on outside click
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [profileMenuOpen]);

  useBackButtonHandler(profileMenuOpen, () => {
    setProfileMenuOpen(false);
    return true;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_DARK_KEY, String(darkMode));
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    if (isCloudVerifiedUser) return;
    try {
      const serializable = localMemos.map((m) => ({
        ...m,
        audioUrl: m.audioUrl?.startsWith('blob:') ? undefined : m.audioUrl,
        attachments: (m.attachments ?? []).filter(
          (att) => !att.url.startsWith('blob:')
        ),
      }));
      localStorage.setItem(STORAGE_MEMOS_KEY, JSON.stringify(serializable));
    } catch {
      setSyncNotice(
        'Local storage limit reached on this device. Remove large attachments to save new changes.'
      );
    }
  }, [localMemos, isCloudVerifiedUser]);

  useEffect(() => {
    if (isCloudVerifiedUser) return;
    try {
      localStorage.setItem(STORAGE_COLLECTIONS_KEY, JSON.stringify(collections));
    } catch {
      // ignore
    }
  }, [collections, isCloudVerifiedUser]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_VIEW_KEY, viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  const memos = useMemo(() => {
    if (!isCloudVerifiedUser) return localMemos;
    return cloudMemos.map((m) => {
      const loaded = attachmentsByMemoId[m.id];
      const atts = loaded !== undefined ? loaded : m.attachments;
      const audioAtt = atts?.find((a) => a.type === 'audio' && a.url);
      return {
        ...m,
        ...(atts !== undefined ? { attachments: atts } : {}),
        ...(audioAtt && !m.audioUrl ? { audioUrl: audioAtt.url } : {}),
      };
    });
  }, [isCloudVerifiedUser, localMemos, cloudMemos, attachmentsByMemoId]);

  const counts = useMemo(
    () => ({
      all: memos.length,
      voice: memos.filter((m) => m.sourceType === 'voice').length,
      written: memos.filter((m) => m.sourceType === 'written').length,
      pinned: memos.filter((m) => m.isPinned).length,
      favorites: memos.filter((m) => m.isFavorite).length,
    }),
    [memos]
  );

  const filteredMemos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = memos.filter((memo) => {
      if (activeCollection) {
        if (memo.collection !== activeCollection) return false;
      } else {
        if (activeFilter === 'voice' && memo.sourceType !== 'voice') return false;
        if (activeFilter === 'written' && memo.sourceType !== 'written') return false;
        if (activeFilter === 'pinned' && !memo.isPinned) return false;
        if (activeFilter === 'favorites' && !memo.isFavorite) return false;
      }

      if (!q) return true;
      const haystack = [
        memo.memoNumber,
        memo.title,
        memo.body,
        memo.collection,
        ...(memo.attachments ?? []).map((a) => `${a.name} ${a.url}`),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });

    return sortMemos(matched, newestFirst);
  }, [memos, activeFilter, activeCollection, searchQuery, newestFirst]);

  const nextMemoNumber = useMemo(() => {
    let maxNum = memos.length;
    for (const m of memos) {
      const match = m.memoNumber.match(/(\d+)/);
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > maxNum) maxNum = val;
      }
    }
    return `MEMO ${String(maxNum + 1).padStart(3, '0')}`;
  }, [memos]);

  const crumbLabel = useMemo(() => {
    if (activeCollection) return activeCollection.toUpperCase();
    switch (activeFilter) {
      case 'voice':
        return 'VOICE';
      case 'written':
        return 'WRITTEN';
      case 'pinned':
        return 'PINNED';
      case 'favorites':
        return 'FAVORITES';
      default:
        return 'ALL MEMOS';
    }
  }, [activeFilter, activeCollection]);

  const sectionHeading = useMemo(() => {
    if (activeCollection) return activeCollection;
    switch (activeFilter) {
      case 'voice':
        return 'Voice memos';
      case 'written':
        return 'Written notes';
      case 'pinned':
        return 'Pinned memos';
      case 'favorites':
        return 'Favorite memos';
      default:
        return 'Recently captured';
    }
  }, [activeFilter, activeCollection]);

  const account: AccountInfo = useMemo(() => {
    if (firebaseUser) {
      return {
        isAuthenticated: true,
        displayName:
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Studio Member',
        subtitle: firebaseUser.email || 'Cloud synced',
        photoURL: firebaseUser.photoURL,
      };
    }
    return {
      isAuthenticated: false,
      displayName: 'Your private space',
      subtitle: 'Saved on this device',
      photoURL: null,
    };
  }, [firebaseUser]);

  const hasPasswordProvider = useMemo(
    () =>
      Boolean(
        firebaseUser?.providerData.some((p) => p.providerId === 'password')
      ),
    [firebaseUser]
  );

  const handleContinueLocal = () => {
    setLocalGuestMode(true);
    try {
      localStorage.setItem(STORAGE_LOCAL_MODE_KEY, 'true');
    } catch {
      // ignore
    }
  };

  const handleRequestLogin = () => {
    setProfileMenuOpen(false);
    setLocalGuestMode(false);
    try {
      localStorage.removeItem(STORAGE_LOCAL_MODE_KEY);
    } catch {
      // ignore
    }
  };

  const handleSignOut = async () => {
    setProfileMenuOpen(false);
    setLocalGuestMode(false);
    try {
      localStorage.removeItem(STORAGE_LOCAL_MODE_KEY);
    } catch {
      // ignore
    }
    try {
      await signOut(auth);
    } catch {
      setSyncNotice('Could not sign out cleanly. Please try again.');
    }
  };

  const handleSendPasswordResetFromProfile = async () => {
    if (!firebaseUser?.email) return;
    setResetSentMsg(null);
    try {
      await sendPasswordResetEmail(auth, firebaseUser.email);
      setResetSentMsg(`Reset link sent to ${firebaseUser.email}`);
    } catch {
      setResetSentMsg('Could not send reset email right now.');
    }
  };

  const handleSelectFilter = (filter: FilterKind) => {
    setActiveCollection(null);
    setActiveFilter(filter);
  };

  const handleSelectCollection = (col: string) => {
    setActiveCollection(col);
  };

  const handleAddCollection = async (name: string) => {
    if (!collections.includes(name)) {
      const next = [...collections, name];
      setCollections(next);
      if (isCloudVerifiedUser && firebaseUser) {
        try {
          await saveUserCollections(firebaseUser.uid, next);
        } catch {
          setSyncNotice('Could not save the new collection to the cloud.');
        }
      }
    }
    setActiveCollection(name);
  };

  const handleTogglePin = async (id: string) => {
    const target = memos.find((m) => m.id === id);
    if (!target) return;
    const nextVal = !target.isPinned;

    if (isCloudVerifiedUser && firebaseUser) {
      setCloudMemos((prev) =>
        prev.map((m) => (m.id === id ? { ...m, isPinned: nextVal } : m))
      );
      try {
        await toggleMemoFlagInFirestore(
          firebaseUser.uid,
          id,
          'isPinned',
          nextVal
        );
      } catch {
        setCloudMemos((prev) =>
          prev.map((m) => (m.id === id ? { ...m, isPinned: !nextVal } : m))
        );
        setSyncNotice('Could not update pin state. Please try again.');
      }
    } else {
      setLocalMemos((prev) =>
        prev.map((m) => (m.id === id ? { ...m, isPinned: nextVal } : m))
      );
    }
  };

  const handleToggleFavorite = async (id: string) => {
    const target = memos.find((m) => m.id === id);
    if (!target) return;
    const nextVal = !target.isFavorite;

    if (isCloudVerifiedUser && firebaseUser) {
      setCloudMemos((prev) =>
        prev.map((m) => (m.id === id ? { ...m, isFavorite: nextVal } : m))
      );
      try {
        await toggleMemoFlagInFirestore(
          firebaseUser.uid,
          id,
          'isFavorite',
          nextVal
        );
      } catch {
        setCloudMemos((prev) =>
          prev.map((m) => (m.id === id ? { ...m, isFavorite: !nextVal } : m))
        );
        setSyncNotice('Could not update favorite state. Please try again.');
      }
    } else {
      setLocalMemos((prev) =>
        prev.map((m) => (m.id === id ? { ...m, isFavorite: nextVal } : m))
      );
    }
  };

  const handleSaveMemo = async (saved: Memo): Promise<boolean> => {
    const existing = memos.find((m) => m.id === saved.id);
    const isNew = !existing;

    if (isCloudVerifiedUser && firebaseUser) {
      const prevAtts = attachmentsByMemoId[saved.id] ?? existing?.attachments ?? [];
      setAttachmentsByMemoId((prev) => ({
        ...prev,
        [saved.id]: saved.attachments ?? [],
      }));
      setCloudMemos((prev) =>
        isNew
          ? [saved, ...prev]
          : prev.map((m) => (m.id === saved.id ? saved : m))
      );

      try {
        const result = await saveMemoToFirestore(
          firebaseUser.uid,
          saved,
          prevAtts,
          Boolean(existing)
        );
        if (result.skippedLargeAttachments > 0) {
          setSyncNotice(
            `${result.skippedLargeAttachments} large file(s) are saved locally on this device only (cloud inline attachments are limited to ~310 KB).`
          );
        }
        setExpandedStackId(saved.id);
        return true;
      } catch {
        setSyncNotice('Could not save memo to the cloud.');
        return false;
      }
    } else {
      setLocalMemos((prev) => {
        if (!isNew) {
          return prev.map((m) => (m.id === saved.id ? saved : m));
        }
        return [saved, ...prev];
      });
      setExpandedStackId(saved.id);
      return true;
    }
  };

  const handleDeleteMemo = async (id: string) => {
    if (isCloudVerifiedUser && firebaseUser) {
      const prevMemos = cloudMemos;
      setCloudMemos((prev) => prev.filter((m) => m.id !== id));
      try {
        await deleteMemoFromFirestore(firebaseUser.uid, id);
      } catch {
        setCloudMemos(prevMemos);
        setSyncNotice('Could not delete memo from the cloud. Please try again.');
      }
    } else {
      setLocalMemos((prev) => prev.filter((m) => m.id !== id));
    }
    if (expandedStackId === id) {
      setExpandedStackId(null);
    }
  };

  const handleAddAttachment = async (memoId: string, att: MemoAttachment) => {
    if (isCloudVerifiedUser && firebaseUser) {
      const currentAtts = attachmentsByMemoId[memoId] ?? [];
      const nextAtts = [...currentAtts, att];
      setAttachmentsByMemoId((prev) => ({ ...prev, [memoId]: nextAtts }));
      try {
        const { synced } = await addAttachmentToFirestore(
          firebaseUser.uid,
          memoId,
          att
        );
        if (!synced) {
          setSyncNotice(
            `"${att.name}" is larger than ~310 KB, so it is saved locally on this device.`
          );
        }
      } catch {
        setAttachmentsByMemoId((prev) => ({ ...prev, [memoId]: currentAtts }));
        setSyncNotice('Could not save attachment to the cloud.');
      }
    } else {
      setLocalMemos((prev) =>
        prev.map((m) =>
          m.id === memoId
            ? { ...m, attachments: [...(m.attachments ?? []), att] }
            : m
        )
      );
    }
  };

  const handleRemoveAttachment = async (memoId: string, attId: string) => {
    if (isCloudVerifiedUser && firebaseUser) {
      const currentAtts = attachmentsByMemoId[memoId] ?? [];
      const nextAtts = currentAtts.filter((a) => a.id !== attId);
      setAttachmentsByMemoId((prev) => ({ ...prev, [memoId]: nextAtts }));
      try {
        await removeAttachmentFromFirestore(firebaseUser.uid, memoId, attId);
      } catch {
        setAttachmentsByMemoId((prev) => ({ ...prev, [memoId]: currentAtts }));
        setSyncNotice('Could not remove attachment from the cloud.');
      }
    } else {
      setLocalMemos((prev) =>
        prev.map((m) =>
          m.id === memoId
            ? {
                ...m,
                attachments: (m.attachments ?? []).filter((a) => a.id !== attId),
              }
            : m
        )
      );
    }
  };

  const openNewMemo = () => {
    setEditingMemoId(null);
    setModalInitialMode('edit');
    setModalOpen(true);
  };

  const openViewMemo = (memo: Memo) => {
    setEditingMemoId(memo.id);
    setModalInitialMode('view');
    setModalOpen(true);
  };

  const openEditMemo = (memo: Memo) => {
    setEditingMemoId(memo.id);
    setModalInitialMode('edit');
    setModalOpen(true);
  };

  const editingMemo = useMemo(
    () => (editingMemoId ? memos.find((m) => m.id === editingMemoId) ?? null : null),
    [editingMemoId, memos]
  );

  const pad3 = (n: number) => String(n).padStart(3, '0');
  const accountInitial =
    account.displayName.trim().charAt(0).toUpperCase() || 'M';

  // Boot splash while auth resolves
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f8edf0] dark:bg-[#181519] grid place-items-center">
        <div className="animate-pulse">
          <AppLogo size={44} />
        </div>
      </div>
    );
  }

  // Show Memo Studio Sign-In screen if not logged in and not in local device mode
  if (!firebaseUser && !localGuestMode) {
    return (
      <>
        <AuthScreen
          onContinueLocal={handleContinueLocal}
          onOpenPrivacy={() => setPrivacyModalOpen(true)}
        />
        <AuthActionModal
          isOpen={urlActionModalOpen}
          onClose={() => setUrlActionModalOpen(false)}
          initialMode={urlActionMode}
          initialCode={urlActionCode}
          onSuccess={() => {
            setUrlActionModalOpen(false);
            setAuthTick((t) => t + 1);
          }}
        />
        <PrivacyPolicyModal
          isOpen={privacyModalOpen}
          onClose={() => setPrivacyModalOpen(false)}
        />
      </>
    );
  }

  // If signed in with unverified email/GitHub email and not choosing local fallback, show verification gate
  if (firebaseUser && !firebaseUser.emailVerified && !localGuestMode) {
    return (
      <>
        <VerificationScreen
          user={firebaseUser}
          onVerified={() => setAuthTick((t) => t + 1)}
          onContinueLocal={handleContinueLocal}
        />
        <AuthActionModal
          isOpen={urlActionModalOpen}
          onClose={() => setUrlActionModalOpen(false)}
          initialMode={urlActionMode}
          initialCode={urlActionCode}
          onSuccess={() => {
            setUrlActionModalOpen(false);
            setAuthTick((t) => t + 1);
          }}
        />
      </>
    );
  }

  return (
    <div
      id="top"
      className="min-h-screen bg-[#f8edf0] dark:bg-[#181519] text-[#201a1d] dark:text-[#f5eaf0]"
    >
      <div className="min-h-screen max-w-[1600px] mx-auto bg-[#fffaf9] dark:bg-[#211d21] shadow-[0_0_80px_rgba(81,43,57,0.06)] flex flex-col md:flex-row">
        {/* Sidebar (All, Voice, Written, Pinned, Favorites + Collections) */}
        <Sidebar
          activeFilter={activeFilter}
          activeCollection={activeCollection}
          collections={collections}
          counts={counts}
          account={account}
          onSelectFilter={handleSelectFilter}
          onSelectCollection={handleSelectCollection}
          onAddCollection={(name) => void handleAddCollection(name)}
          onSignOut={() => void handleSignOut()}
          onRequestLogin={handleRequestLogin}
          onOpenPrivacyPolicy={() => setPrivacyModalOpen(true)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* Mobile Brand Header */}
        <div className="md:hidden flex items-center justify-between px-4 py-3.5 bg-[#fbf3f4] dark:bg-[#272127] border-b border-[#eadde1] dark:border-[#42353e]">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleSelectFilter('all');
            }}
            className="flex items-center gap-2.5 text-[17px] font-extrabold tracking-[-0.8px]"
          >
            <AppLogo size={30} />
            <span>
              memo<span className="font-normal text-[#9d858e]">studio</span>
            </span>
          </a>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open workspace menu"
            className="p-2 rounded-lg text-[#71646a] dark:text-[#c1aeb8] hover:bg-[#f1dce3] dark:hover:bg-[#49333f] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-5 sm:px-[6.2%] flex flex-col">
          {/* Top Breadcrumb Bar */}
          <header className="h-[53px] sm:h-[76px] flex items-center justify-between border-b border-[#f0e6e8] dark:border-[#42353e]">
            <div className="font-mono text-[9.5px] tracking-[1.5px] text-[#a28f97] uppercase truncate">
              YOUR WORKSPACE <span className="px-2 text-[#d5c5cb]">/</span>{' '}
              <b className="text-[#65545b] dark:text-[#d8c4ce] font-medium">
                {crumbLabel}
              </b>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <a
                href="/app-debug.apk"
                download="MemoStudio-debug.apk"
                title="Download Android Debug APK"
                className="h-[36px] px-3 rounded-lg bg-[#f1dce3] dark:bg-[#49333f] text-[#8e4f68] dark:text-[#f2c4d6] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download APK</span>
              </a>

              <button
                type="button"
                onClick={() => setDarkMode((v) => !v)}
                aria-label="Toggle appearance"
                title="Toggle appearance"
                className="p-2 rounded-lg text-[#8e7b84] dark:text-[#c7b3bd] hover:bg-[#f1dce3]/50 dark:hover:bg-[#49333f]/50 transition-colors cursor-pointer"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>

              {/* Profile Menu Popover */}
              <div ref={profileMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((v) => !v);
                    setResetSentMsg(null);
                  }}
                  aria-haspopup="true"
                  aria-expanded={profileMenuOpen}
                  title="Account"
                  className="w-[30px] h-[30px] rounded-full bg-[#e8c0cf] text-[#694657] flex items-center justify-center text-xs font-bold overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d18aa3]"
                >
                  {account.photoURL ? (
                    <img
                      src={account.photoURL}
                      alt={account.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    accountInitial
                  )}
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 top-10 w-[248px] bg-white dark:bg-[#302830] border border-[#eadde1] dark:border-[#51424d] rounded-xl p-4 shadow-[0_18px_50px_rgba(77,40,48,0.12)] z-30">
                    <strong className="block text-[13px] text-[#33252b] dark:text-[#f6eaf0] truncate">
                      {account.displayName}
                    </strong>
                    <small className="block text-[11px] text-[#a28f97] mt-0.5 truncate">
                      {account.subtitle}
                    </small>

                    {account.isAuthenticated ? (
                      <div className="mt-3.5 space-y-2">
                        {hasPasswordProvider && firebaseUser?.email && (
                          <button
                            type="button"
                            onClick={() => void handleSendPasswordResetFromProfile()}
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2 px-3 border border-[#eadde1] dark:border-[#51424d] text-[#65545b] dark:text-[#d8c4ce] text-xs font-medium hover:bg-[#f7e9ed]/60 dark:hover:bg-[#3d323b] transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Send password reset</span>
                          </button>
                        )}
                        {resetSentMsg && (
                          <p className="text-[11px] text-[#6a5660] dark:text-[#d8c4ce] leading-snug">
                            {resetSentMsg}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleSignOut()}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2.5 px-3 bg-[#f4eaed] dark:bg-[#3d323b] text-[#806d75] dark:text-[#e3d2da] text-xs font-semibold hover:bg-[#efdbe2] dark:hover:bg-[#4c3e4a] transition-colors cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign out</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setDeleteAccountOpen(true);
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2 px-3 text-[#b5476d] dark:text-[#f3b6cb] text-xs font-medium hover:bg-[#f9eaef] dark:hover:bg-[#3b2530] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete account</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleRequestLogin}
                        className="mt-3.5 w-full inline-flex items-center justify-center gap-1.5 rounded-[7px] py-2.5 px-3 bg-[#282128] dark:bg-[#f1dce3] text-white dark:text-[#282128] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Sign in &amp; sync</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Actionable sync/save error notice (shown only if an error occurs) */}
          {syncNotice && (
            <div
              role="alert"
              className="mt-4 px-4 py-2.5 rounded-[9px] bg-[#f9eaef] dark:bg-[#3b2530] border border-[#ebd0da] dark:border-[#583747] text-xs text-[#8f3254] dark:text-[#f3b6cb] flex items-center justify-between gap-3"
            >
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                aria-label="Dismiss notice"
                className="p-1 hover:opacity-70 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Welcome Hero */}
          <section className="flex items-center justify-between gap-4 py-8 sm:pt-[52px] sm:pb-[38px]">
            <div>
              <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase mb-3 sm:mb-[17px]">
                A LITTLE SPACE FOR BIG THOUGHTS
              </div>
              <h1 className="text-[38px] min-[391px]:text-[43px] sm:text-[clamp(38px,5vw,62px)] font-extrabold leading-[0.99] tracking-[-2.7px] sm:tracking-[-3.6px]">
                Your mind,
                <br />
                <em className="font-serif-editorial italic font-normal text-[#cb7793] tracking-[-2px]">
                  made tangible.
                </em>
              </h1>
              <p className="text-[#9b8990] text-[13px] mt-4">
                Catch the thought. Keep the good stuff.
              </p>
            </div>

            {/* Circular Est. 2026 Stamp */}
            <div
              aria-hidden="true"
              className="relative w-[68px] h-[68px] sm:w-[92px] sm:h-[92px] border border-[#e8cfd8] dark:border-[#51424d] rounded-full flex flex-col items-center justify-center text-[#b78396] rotate-[9deg] shrink-0 sm:mr-[5%]"
            >
              <span className="font-mono text-[7px] sm:text-[8px] tracking-[2px]">
                EST.
              </span>
              <strong className="font-serif-editorial text-[17px] sm:text-[22px] leading-[0.9] text-center mt-1 font-normal">
                20
                <br />
                26
              </strong>
              <i className="not-italic absolute -right-2.5 -top-0.5 text-base sm:text-xl text-[#d88aa5]">
                ✳
              </i>
            </div>
          </section>

          {/* Search & Actions Toolbar */}
          <section className="flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-[15px]">
            <div className="h-[46px] w-full sm:flex-1 sm:max-w-[570px] border border-[#eadde1] dark:border-[#51424d] rounded-[9px] bg-white dark:bg-[#302830] flex items-center px-3.5 gap-2.5">
              <Search className="w-4 h-4 text-[#a48e98] shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search your memos, ideas, words…"
                aria-label="Search memos"
                className="w-full bg-transparent text-xs text-[#201a1d] dark:text-[#f4eaf0] placeholder:text-[#b4a6ac] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="p-1 text-[#a48e98] hover:text-[#201a1d] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="w-full sm:w-auto sm:ml-auto flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setNewestFirst((v) => !v)}
                className="flex-1 sm:flex-none h-[43px] px-4 rounded-[8px] bg-white dark:bg-[#302830] border border-[#eadde1] dark:border-[#51424d] text-xs font-semibold text-[#85737b] dark:text-[#d1bcc5] inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{newestFirst ? 'Newest first' : 'Oldest first'}</span>
              </button>

              <button
                type="button"
                onClick={openNewMemo}
                className="flex-1 sm:flex-none h-[43px] px-4 rounded-[8px] bg-[#292329] dark:bg-[#f1dce3] text-white dark:text-[#292329] border border-[#292329] dark:border-[#f1dce3] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_5px_12px_rgba(48,35,42,0.09)] hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>New memo</span>
              </button>
            </div>
          </section>

          {/* Stats Row */}
          <section className="flex items-center justify-between sm:justify-start sm:gap-[52px] py-5 sm:pt-7 sm:pb-8 border-b border-[#f0e6e8] dark:border-[#42353e] mb-7 sm:mb-[37px]">
            <div className="flex flex-col gap-1">
              <strong className="font-serif-editorial text-[19px] sm:text-[22px] font-normal text-[#5a424d] dark:text-[#e6d0da] tabular-nums">
                {pad3(counts.all)}
              </strong>
              <span className="font-mono text-[8px] sm:text-[9px] tracking-[1.1px] text-[#ae9ca3] uppercase">
                MEMOS CAPTURED
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <strong className="font-serif-editorial text-[19px] sm:text-[22px] font-normal text-[#5a424d] dark:text-[#e6d0da] tabular-nums">
                {pad3(counts.voice)}
              </strong>
              <span className="font-mono text-[8px] sm:text-[9px] tracking-[1.1px] text-[#ae9ca3] uppercase">
                VOICE NOTES
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <strong className="font-serif-editorial text-[19px] sm:text-[22px] font-normal text-[#5a424d] dark:text-[#e6d0da] tabular-nums">
                {pad3(counts.all)}
              </strong>
              <span className="font-mono text-[8px] sm:text-[9px] tracking-[1.1px] text-[#ae9ca3] uppercase">
                IDEAS THIS MONTH
              </span>
            </div>

            <div className="hidden md:block ml-auto self-center font-serif-editorial italic text-xs text-[#b19da5]">
              Your ideas are yours. Always.
            </div>
          </section>

          {/* Archive Heading & Grid / Stack View Toggle */}
          <section className="flex items-end justify-between gap-4 mb-5">
            <div>
              <div className="font-mono text-[10px] font-medium tracking-[1.5px] text-[#a28f97] uppercase mb-2">
                THE ARCHIVE
              </div>
              <h2 className="text-[19px] sm:text-[22px] font-bold tracking-[-0.7px]">
                {sectionHeading}{' '}
                <span className="text-[15px] text-[#d68aa4] ml-1">✳</span>
              </h2>
            </div>

            {/* View Toggle: Box Grid | Folder Stack */}
            <div
              role="tablist"
              aria-label="Archive view mode"
              className="border border-[#eadde1] dark:border-[#51424d] rounded-[7px] p-[3px] flex items-center gap-0.5 shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'grid'}
                title="Grid view"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'grid'
                    ? 'bg-[#f2e1e7] dark:bg-[#49333f] text-[#684b58] dark:text-[#f6eaf0]'
                    : 'text-[#a38f98] hover:text-[#684b58] dark:hover:text-[#f6eaf0]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Grid</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'stack'}
                title="Stack view"
                onClick={() => setViewMode('stack')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'stack'
                    ? 'bg-[#f2e1e7] dark:bg-[#49333f] text-[#684b58] dark:text-[#f6eaf0]'
                    : 'text-[#a38f98] hover:text-[#684b58] dark:hover:text-[#f6eaf0]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Stack</span>
              </button>
            </div>
          </section>

          {/* Archive Content */}
          <section className="flex-1">
            {workspaceLoading && memos.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-10">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-[208px] rounded-[10px] bg-[#f3e7ea]/70 dark:bg-[#2d252c] animate-pulse"
                  />
                ))}
              </div>
            ) : filteredMemos.length === 0 ? (
              <div className="text-center py-16 px-5">
                <div className="text-[34px] text-[#d58ba5]">✳</div>
                <h3 className="font-serif-editorial text-2xl font-normal my-2.5">
                  No memos here yet.
                </h3>
                <p className="text-[13px] text-[#9b8990] mb-5">
                  {activeFilter === 'favorites'
                    ? 'Heart any memo to save it to your favorites.'
                    : activeFilter === 'pinned'
                    ? 'Pin any memo to keep it at the top.'
                    : 'Every good idea starts somewhere. Capture your first one.'}
                </p>
                <div className="flex items-center justify-center gap-3">
                  {(activeFilter !== 'all' || activeCollection || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveFilter('all');
                        setActiveCollection(null);
                        setSearchQuery('');
                      }}
                      className="h-[43px] px-4 rounded-[8px] border border-[#eadde1] dark:border-[#51424d] text-xs font-semibold cursor-pointer"
                    >
                      Show all memos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openNewMemo}
                    className="h-[43px] px-4 rounded-[8px] bg-[#292329] dark:bg-[#f1dce3] text-white dark:text-[#292329] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create a memo</span>
                  </button>
                </div>
              </div>
            ) : viewMode === 'grid' ? (
              <GridView
                memos={filteredMemos}
                onOpenMemo={openViewMemo}
                onTogglePin={(id) => void handleTogglePin(id)}
                onToggleFavorite={(id) => void handleToggleFavorite(id)}
              />
            ) : (
              <StackView
                memos={filteredMemos}
                expandedId={expandedStackId}
                cloudUid={isCloudVerifiedUser && firebaseUser ? firebaseUser.uid : undefined}
                onSelectMemo={(id) => {
                  const next = expandedStackId === id ? null : id;
                  setExpandedStackId(next);
                }}
                onTogglePin={(id) => void handleTogglePin(id)}
                onToggleFavorite={(id) => void handleToggleFavorite(id)}
                onEditMemo={openEditMemo}
                onDeleteMemo={(id) => void handleDeleteMemo(id)}
                onAddAttachment={(memoId, att) =>
                  void handleAddAttachment(memoId, att)
                }
                onRemoveAttachment={(memoId, attId) =>
                  void handleRemoveAttachment(memoId, attId)
                }
              />
            )}
          </section>

          {/* Footer */}
          <footer className="py-10 pb-7 text-center font-mono text-[9px] tracking-[1.5px] text-[#b5a4aa] uppercase">
            MADE FOR THE THOUGHTS THAT FIND YOU{' '}
            <span className="text-[#d88aa5] ml-2">✳</span>
          </footer>
        </main>
      </div>

      {/* Catch That Thought Modal */}
      <MemoModal
        isOpen={modalOpen}
        memo={editingMemo}
        initialMode={modalInitialMode}
        nextMemoNumber={nextMemoNumber}
        collections={collections}
        cloudUid={isCloudVerifiedUser && firebaseUser ? firebaseUser.uid : undefined}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveMemo}
        onDelete={(id) => void handleDeleteMemo(id)}
      />

      {/* Permanent Account Deletion Modal */}
      <DeleteAccountModal
        isOpen={deleteAccountOpen}
        user={firebaseUser}
        onClose={() => setDeleteAccountOpen(false)}
        onDeleted={() => {
          setDeleteAccountOpen(false);
          setModalOpen(false);
          setCloudMemos([]);
          setAttachmentsByMemoId({});
          setLocalGuestMode(false);
        }}
      />

      {/* Privacy Policy Modal */}
      <PrivacyPolicyModal
        isOpen={privacyModalOpen}
        onClose={() => setPrivacyModalOpen(false)}
      />

      {/* Deep-Link Auth Action Modal */}
      <AuthActionModal
        isOpen={urlActionModalOpen}
        onClose={() => setUrlActionModalOpen(false)}
        initialMode={urlActionMode}
        initialCode={urlActionCode}
        onSuccess={() => {
          setUrlActionModalOpen(false);
          setAuthTick((t) => t + 1);
        }}
      />
    </div>
  );
}
