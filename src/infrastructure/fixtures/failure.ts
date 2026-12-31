/** A native command's failure, as the backend sends it. */
export function failure(code: string) {
    return { code, message: code };
}
