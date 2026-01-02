import { config } from 'dotenv';
config();

import '@/ai/flows/generate-beneficiary-description.ts';
import '@/ai/flows/verify-face.ts';
import '@/ai/flows/verify-beneficiary-face.ts';
