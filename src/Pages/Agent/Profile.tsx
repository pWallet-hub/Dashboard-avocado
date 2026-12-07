import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UserProfile from '../../components/Profile/UserProfile';
import { getProfile } from '../../services/authService';
import type { User } from '../../services/usersService';

export default function Profile() {
  const [user, setUser] = useState<User | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    getProfile().then(setUser).catch(() => setUser(null));
  }, []);

  return (
    <UserProfile
      user={user}
      isOpen={true}
      onClose={() => navigate('/dashboard/agent')}
      onUpdate={setUser}
    />
  );
}
