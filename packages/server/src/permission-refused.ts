/**
 * A caller who is authenticated and may not perform what the route requires, thrown by the authorization
 * guard so the app's one `onError` renders and logs it.
 *
 * `permissions` is what the route asked for, never who asked: the log needs it to say which guard refused,
 * and the answer withholds it, because a 403 naming the resource draws the permission map for the caller
 * who just failed it.
 */
export class PermissionRefused extends Error {
  constructor(readonly permissions: Readonly<Record<string, readonly string[]>>) {
    super('The caller may not perform every action this route requires');
    this.name = 'PermissionRefused';
  }
}
