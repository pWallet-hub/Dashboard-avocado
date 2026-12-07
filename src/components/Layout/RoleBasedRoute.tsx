import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

interface RoleBasedRouteProps {
  /** API role names as stored at login, e.g. 'admin', 'shop_manager'. */
  allowedRoles: string[];
  children: ReactNode;
}

const RoleBasedRoute = ({ allowedRoles, children }: RoleBasedRouteProps) => {
  const userRole = localStorage.getItem('role');
  
  if (!userRole || !allowedRoles.includes(userRole)) {
    // Redirect to user's own dashboard
    const rolePath = userRole ? userRole.replace('_', '-') : 'farmer';
    return <Navigate to={`/dashboard/${rolePath}`} replace />;
  }
  
  return <>{children}</>;
};

export default RoleBasedRoute;