import { db } from '@/lib/db';
import { getSessionUser, requireOwner } from '@/lib/auth';
import { body, json, route } from '@/lib/api';

export const GET = route(async () => {
  const user = await getSessionUser();
  return json({ albums: await db().listAlbums({ viewerId: user?.id ?? null }) });
});

export const POST = route(async (req: Request) => {
  const owner = await requireOwner();
  const input = await body<{
    title?: string;
    description?: string;
    visibility?: 'public' | 'private';
    drive_folder_id?: string;
    clustering_enabled?: boolean;
    show_names_to_guests?: boolean;
  }>(req);
  const album = await db().createAlbum({
    owner_id: owner.id,
    title: input.title?.trim() || 'อัลบั้มใหม่',
    description: input.description ?? null,
    visibility: input.visibility ?? 'private',
    drive_folder_id: input.drive_folder_id ?? null,
    clustering_enabled: input.clustering_enabled ?? false,
    show_names_to_guests: input.show_names_to_guests ?? false,
  });
  return json({ album }, { status: 201 });
});
