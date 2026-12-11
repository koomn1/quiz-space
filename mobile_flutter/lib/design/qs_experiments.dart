// Layouts that are built but not yet switched on.
//
// A flag here is a build-time switch, not a setting: the default build never
// contains the new path, and a build that wants it asks for it with
// --dart-define. That keeps an unfinished layout out of what people install
// while still letting a test build or a phone try it.
const bool kSecretWordReferenceLayout =
    bool.fromEnvironment('SECRET_WORD_REFERENCE_LAYOUT');
