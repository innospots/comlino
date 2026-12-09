/** Plain Cordis component kept in a package so the app shell stays thin. */
export const helloComponent = {
  id: 'example.hello',
  apply() {
    console.log('Hello from the Comlino minimal application')
  }
}
