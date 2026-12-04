// Playwright exception messages may contain request headers, cookies and URLs.
// Never persist the original message/stack or arbitrary assertion values.
export function safeFailure(error){
 const message=typeof error?.message==='string'?error.message:''
 const known=/^(NOT_RUN_[A-Z_]+|TARGET_MISMATCH|FUNCTION_COUNTER_SOURCE_OR_RESET_DRIFT|SYNTHETIC_(?:HTTP_BOUNDARY_INVALID|CENTRAL_LOGIN_DENIED|SSO_START_FAILED|AUTHORIZE_DENIED|CALLBACK_FAILED|UNEXPECTED_CALLBACK_ERROR|NATIVE_LOGIN_DENIED|RECEIVER_WARMUP_FAILED|CHECK_FAILED))$/.exec(message)?.[1]
 const transport=/\b(ECONNREFUSED|ETIMEDOUT|ECONNRESET|EHOSTUNREACH)\b/.exec(message)?.[1]
 return {code:known??transport??(error?.code==='ERR_ASSERTION'?'ASSERTION_FAILED':'WINDOW_STAGE_FAILED'),kind:/^[A-Za-z]+Error$/.test(error?.name??'')?error.name:'Error',...(typeof error?.actual==='number'?{actual:error.actual}:{}),...(typeof error?.expected==='number'?{expected:error.expected}:{})}
}
