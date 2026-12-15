export const LOCAL_AI_ISSUER: string;
type LocalInput = {subject:string;audience:string;method:string;url:string;body?:string;now?:number};
export function signLocalAiRequest(input: LocalInput & {privateKey:string;nonce?:string}): string;
export function verifyLocalAiRequest(input: LocalInput & {proof:string;publicKey:string}): Record<string,unknown>;
