import { handlers } from '../server/handlers.js';

const { signIn, remove } = handlers();
export { signIn as POST, remove as DELETE };
