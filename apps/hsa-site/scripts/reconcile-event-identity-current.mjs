// The supported identity reconciliation entrypoint.  Keep legacy rounds
// executable for ordered replay, but direct normal repairs to the round that
// also writes the current policy, review epoch, and five-factor evidence.
import './reconcile-event-identity-round4.mjs';
