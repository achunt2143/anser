// check: is Anser's own system there and whole?  start: restart into it, once.
const { execFile } = require('child_process');
const Service = require('webos-service');

const service = new Service('org.anser.start.service');

const run = what => message => {
  execFile('/bin/sh', ['/userdata/anser/anser.sh', what], {
    env: { ...process.env, PATH: '/usr/sbin:/usr/bin:/sbin:/bin' },
  }, (error, stdout) => message.respond(error
    ? { returnValue: false, errorCode: 1, errorText: stdout.trim() || 'Anser is not installed on this phone.' }
    : { returnValue: true }));
};

service.register('check', run('check'));
service.register('start', run('own'));
