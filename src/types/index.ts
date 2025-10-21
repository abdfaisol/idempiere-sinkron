export interface CustomRequest extends Express.Request {
    user?: any; // Extend with user type if needed
}

export interface CustomResponse extends Express.Response {
    // Add any custom response properties if needed
}

export interface NextFunction {
    (err?: any): void;
}