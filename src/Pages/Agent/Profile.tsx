import { useEffect, useState } from 'react';
import UserProfile from '../../components/Profile/UserProfile';
import { getProfile } from '../../services/authService';
import type { User } from '../../services/usersService';

export default function Profile() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    getProfile().then(setUser).catch(() => setUser(null));
  }, []);

  return (
    <UserProfile
      user={user}
      onUpdate={setUser}
    />
  );
}
