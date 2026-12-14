"use client";

import { captureEntry, trackLogin, trackVisit } from "@/lib/attribution";
import { auth } from "@/lib/firebase/clientApp";
import { registerServiceWorker, syncPush } from "@/lib/pwa";
import { createUser, getUserById } from "@/lib/firestore/users";
import { UserDoc } from "@/models/User";
import { onAuthStateChanged, User } from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

interface AuthContextValue {
  currentUser: User | null;
  /** Documento privado users/{uid}; null si no hay sesión */
  userDoc: UserDoc | null;
  loading: boolean;
  reloadUserDoc: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  currentUser: null,
  userDoc: null,
  loading: true,
  reloadUserDoc: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userDoc, setUserDoc] = useState<UserDoc | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Origen de la visita: se anota antes de que cambie la URL
    captureEntry();
    trackVisit();
    registerServiceWorker();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setLoading(true);
      setCurrentUser(user);
      if (user) {
        try {
          // Crea users/{uid} la primera vez y sincroniza el perfil público
          const { created } = await createUser(user);
          trackLogin(user.uid, () => user.getIdToken(), created);
          syncPush(user.uid, () => user.getIdToken());
          setUserDoc(await getUserById(user.uid));
        } catch (err) {
          console.error("Error cargando el usuario", err);
          setUserDoc(null);
        }
      } else {
        setUserDoc(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const reloadUserDoc = useCallback(async () => {
    if (!currentUser) return;
    setUserDoc(await getUserById(currentUser.uid));
  }, [currentUser]);

  return (
    <AuthContext.Provider
      value={{ currentUser, userDoc, loading, reloadUserDoc }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
