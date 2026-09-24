import { Credentials } from '../../domain/auth/Credentials.js';

export class AuthenticateUser {
  constructor(userRepository) {
    this.userRepository = userRepository;
  }

  async execute(username, password) {
    const credentials = new Credentials(username, password);
    return this.userRepository.findByCredentials(credentials);
  }
}
