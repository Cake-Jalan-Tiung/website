/** A no with a reason the person can read and act on. Anything else that goes wrong is logged and shown as a plain failure. */
export class Refusal extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'Refusal';
    this.status = status;
  }
}
