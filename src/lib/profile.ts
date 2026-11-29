import { supabase } from './supabase';

// Perfil (nome e foto) guardado no Supabase, tabela public.profiles.
// Uma cópia da foto fica no aparelho, por e-mail, para a tela de login abrir rápido.

const CACHE_KEY = 'sismnv_avatar_cache';
const AVATAR_SIZE = 256;

function readCache(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function getCachedAvatar(email: string): string | null {
  return readCache()[email.trim().toLowerCase()] || null;
}

export function setCachedAvatar(email: string, avatar: string | null | undefined) {
  try {
    const cache = readCache();
    const key = email.trim().toLowerCase();
    if (avatar) cache[key] = avatar;
    else delete cache[key];
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* sem espaço ou modo privado: segue sem cache */
  }
}

// Reduz fotos enviadas pelo usuário para 256x256 (JPEG), para caber no banco e carregar rápido.
export async function shrinkAvatar(src: string): Promise<string> {
  if (!src.startsWith('data:image/') || src.startsWith('data:image/svg')) return src;
  const img = new Image();
  img.src = src;
  await img.decode();
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(AVATAR_SIZE, side);
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.drawImage(
    img,
    (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side,
    0, 0, canvas.width, canvas.height
  );
  return canvas.toDataURL('image/jpeg', 0.85);
}

// null = ainda não tem perfil no servidor; undefined = não deu para consultar
export async function fetchMyProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('name, avatar')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    console.error('Falha ao ler perfil no servidor:', error.message);
    return undefined;
  }
  return data as { name: string | null; avatar: string | null } | null;
}

export async function saveMyProfile(userId: string, fields: { name?: string; avatar?: string }) {
  const row: Record<string, unknown> = { user_id: userId, email: '' }; // e-mail é preenchido pelo servidor
  if (fields.name !== undefined) row.name = fields.name;
  if (fields.avatar !== undefined) row.avatar = await shrinkAvatar(fields.avatar);
  const { error } = await supabase.from('profiles').upsert(row);
  if (error) console.error('Falha ao salvar perfil no servidor:', error.message);
  return { avatar: row.avatar as string | undefined, error };
}

// null = e-mail sem foto; undefined = não deu para consultar (sem internet etc.)
export async function fetchLoginAvatar(email: string): Promise<string | null | undefined> {
  const { data, error } = await supabase.rpc('login_avatar', { p_email: email.trim() });
  if (error) return undefined;
  return (data as string | null) || null;
}
