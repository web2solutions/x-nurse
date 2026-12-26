import { organsOfMen } from './atlas-men';
import organsOfWomen from './atlas-women';
import type { BodySystem, Sex } from './scene-layout';

/** The names of what each system shows, in the model of a man and in the one of a woman. */
const atlasOrgans: Record<Sex, Record<BodySystem, readonly string[]>> = {
  men: organsOfMen, women: organsOfWomen,
};

export default atlasOrgans;
