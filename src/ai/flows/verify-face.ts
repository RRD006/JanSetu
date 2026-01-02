'use server';
/**
 * @fileOverview Flow for verifying a face against a set of existing photos to prevent duplicates.
 *
 * - verifyFace - A function that performs the face verification.
 * - VerifyFaceInput - The input type for the verifyFace function.
 * - VerifyFaceOutput - The return type for the verifyFace function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const VerifyFaceInputSchema = z.object({
  photoDataUri: z
    .string()
    .describe(
      "A photo of the beneficiary to verify, as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
  existingPhotos: z
    .array(z.string())
    .describe(
      'An array of existing beneficiary photos (as data URIs) to compare against.'
    ),
});

export type VerifyFaceInput = z.infer<typeof VerifyFaceInputSchema>;

const VerifyFaceOutputSchema = z.object({
  isDuplicate: z
    .boolean()
    .describe(
      'Whether the provided photo is a likely duplicate of any of the existing photos.'
    ),
  reason: z
    .string()
    .describe(
      'A brief explanation for the decision, e.g., "The face matches an existing beneficiary" or "This appears to be a new individual."'
    ),
});

export type VerifyFaceOutput = z.infer<typeof VerifyFaceOutputSchema>;

export async function verifyFace(
  input: VerifyFaceInput
): Promise<VerifyFaceOutput> {
  return verifyFaceFlow(input);
}

const prompt = ai.definePrompt({
  name: 'verifyFacePrompt',
  input: {schema: VerifyFaceInputSchema},
  output: {schema: VerifyFaceOutputSchema},
  prompt: `You are an advanced facial recognition system. Your task is to determine if the new "Verification Photo" is a likely duplicate of any of the "Existing Photos".

Analyze the face in the "Verification Photo". Compare it against each face in the "Existing Photos" list.

- If you find a strong match, set "isDuplicate" to true and provide a reason.
- If the person in the "Verification Photo" appears to be a new individual not present in the "Existing Photos", set "isDuplicate" to false.
- Account for minor variations like lighting, angle, and expression. Only flag clear duplicates of the same person.

Verification Photo:
{{media url=photoDataUri}}

Existing Photos:
{{#each existingPhotos}}
- {{media url=this}}
{{/each}}
`,
});

const verifyFaceFlow = ai.defineFlow(
  {
    name: 'verifyFaceFlow',
    inputSchema: VerifyFaceInputSchema,
    outputSchema: VerifyFaceOutputSchema,
  },
  async input => {
    if (input.existingPhotos.length === 0) {
      return {
        isDuplicate: false,
        reason: 'No existing photos to compare against. This is the first entry.',
      };
    }
    const {output} = await prompt(input);
    return output!;
  }
);
