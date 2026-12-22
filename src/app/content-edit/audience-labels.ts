import { PageAudience } from '../bff.service';

export const AUDIENCE_LABELS: Record<PageAudience, string> = {
  public: 'Everyone (signed in or not)',
  guests: 'Signed-out visitors only',
  members: 'Any signed-in member',
  mod: 'Moderators and above',
  admin: 'Admins and above',
  superadmin: 'Superadmins only',
};
