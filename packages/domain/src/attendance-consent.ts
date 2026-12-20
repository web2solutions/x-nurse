/** Recording starts only after both parties consent (023/FR-015). */
export default class AttendanceConsent {
  static canRecord(professionalConsent: boolean, patientConsent: boolean): boolean {
    return professionalConsent && patientConsent;
  }
}
