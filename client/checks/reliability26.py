"""After responses.py on the disposable TestBuild emulator."""
from emulator import *
requests=[]
partial='## Partial\n\n'+'word '*700
class Interrupted(Mock):
    def do_POST(self):
        req=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        requests.append(req)
        self.reply('text/event-stream')
        def emit(event):
            self.wfile.write(('data: '+json.dumps(event)+'\n\n').encode())
            self.wfile.flush()
        if len(requests)==1:
            emit(dict(type='response.output_text.delta',delta=partial))
            return
        emit(dict(type='response.output_text.delta',delta='\n\n**Completed**'))
        emit(dict(type='response.completed',response=dict(status='completed',output=[])))

with ThreadingHTTPServer(('127.0.0.1',18695),Interrupted) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    adb('reverse','tcp:18695','tcp:18695')
    try:
        launch()
        wait("launchComplete")
        js('createChat();active.model="0.0";active.web=false;renderBar();composer();persist()')
        send('interrupted')
        wait('!job && !!active.messages[1]?.error')
        assert js('active.messages[1].text.length')==len(partial)
        launch()
        wait('launchComplete')
        click('continueReply:1')
        wait('!job && !!document.querySelector(".prose strong")')
        assert js('active.messages[1].text')==partial+'\n\n**Completed**'
        assert partial in json.dumps(requests[-1]).replace('\\n','\n')
        assert js('active.messages[1].alternatives[0].text.length')==len(partial)
        send('follow up')
        wait('!job && active.messages.length===4')
        old=js('active.id')
        js('editMessage(0)')
        assert js('document.querySelectorAll(".editImpact p").length')==3
        js('document.querySelector(".editImpact").open=true')
        shot('edit-preview26')
        send('edited')
        wait('!job && active.messages.length===2')
        assert js('active.parent')==old
        assert js('chats.find(c=>c.id===active.parent).messages.length')==4
        print('PASS partial SSE, restart, continuation, markdown, answer history, edit preview and fork')
    finally:
        adb('reverse','--remove','tcp:18695')
        adb('forward','--remove','tcp:19897')
        server.shutdown()
