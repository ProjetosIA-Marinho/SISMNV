import type { User } from '@supabase/supabase-js';
import type { AuthUser } from '../types';

export const DEFAULT_AVATAR =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuCxBAshwmUynhjtsH0L8ebm92U3El4HH-3A00rJylXxlQuL0uGPeeWORWgxNzOAEmJE6MK7GyaSybaqE_II6ITA0atSLAEh_KMtsCC5T5hdyGh0vw5CFdb_FGN29Jt0jAwgQBIaQpfNxRWjzykYlLb2bwOvPGreTFjPKxRNYeOe7MA2-tr89WCtq2cDJKCA1JOb4DWq1kNvNqFOH3ORegq2nL8-ibRGtWHDBDZNjmnYSfpDfalXirFvog';

// Nome, cargo e nível de acesso vêm do "user_metadata" do usuário no Supabase
// (Authentication → Users → editar). Sem eles, usa valores padrão.
export function buildAuthUser(user: User): AuthUser {
  const meta = (user.user_metadata || {}) as Record<string, any>;
  const email = user.email || '';
  const fallbackName = email.split('@')[0].replace(/[._-]/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  const level = meta.accessLevel;
  return {
    id: user.id,
    name: meta.name || meta.full_name || fallbackName,
    email,
    role: meta.role || 'Membro',
    accessLevel: level === 'Admin' || level === 'Editor' || level === 'Viewer' ? level : 'Admin',
    avatar: meta.avatar || meta.avatar_url || DEFAULT_AVATAR,
  };
}
