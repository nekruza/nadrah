import { handlers } from '../server/handlers.js';

const { readProfile, saveProfile } = handlers();
export { readProfile as GET, saveProfile as PUT };
