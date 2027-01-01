package api

import "testing"

func TestCallDelivery(t *testing.T) {
	const caller, peer int64 = 998801, 998802
	if deliverCall(caller, peer, "end", "offline") {
		t.Fatal("offline delivery")
	}
	inbox := make(chan string, 1)
	signals := make(chan string, 1)
	dmSubs[peer] = map[chan string]bool{inbox: true}
	dmCalls[inbox] = signals
	defer func() { delete(dmSubs, peer); delete(dmCalls, inbox); delete(lastDial, caller) }()
	inbox <- "update"
	if !deliverCall(caller, peer, "invite", "one") || <-signals != "one" {
		t.Fatal("lost invite")
	}
	if deliverCall(caller, peer, "invite", "two") {
		t.Fatal("redial")
	}
	if <-inbox != "update" {
		t.Fatal("lost inbox event")
	}
	if deliverCall(peer, caller, "accept", "wrong") {
		t.Fatal("wrong recipient")
	}
}
func TestCallPackets(t *testing.T) {
	p := callPacket{ID: "0123456789abcdef0123456789abcdef", Kind: "invite"}
	if !p.valid() {
		t.Fatal("invite")
	}
	p.SDP = "unexpected"
	if p.valid() {
		t.Fatal("unexpected SDP")
	}
	p.Kind = "group"
	if p.valid() {
		t.Fatal("unexpected kind")
	}
}
