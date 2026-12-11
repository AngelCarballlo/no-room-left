extends SceneTree

var fails := 0

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		fails+=1
		printerr(why)

func frames(n: int) -> void:
	for _i in range(n):
		await process_frame

func click(at: Vector2) -> void:
	for down: bool in [true,false]:
		var e:=InputEventMouseButton.new()
		e.pressed=down
		e.position=at
		e.global_position=at
		e.button_index=MOUSE_BUTTON_LEFT
		root.push_input(e,true)

func exercise() -> void:
	var game: Control=load("res://main.tscn").instantiate()
	root.size=Vector2i(390,844)
	root.add_child(game)
	await frames(2)
	expect(game.get_node_or_null("TrainScore")!=null,"Missing score controller in the playable scene")
	if fails:
		quit(1)
		return
	var score=game.get_node("TrainScore")
	var capture:=AudioEffectCapture.new()
	AudioServer.add_bus_effect(0,capture)
	await frames(33)
	expect(score.beds[0].playing and is_equal_approx(score.gains[0],1.0),"Sun bed should settle at its normal level")
	expect(capture.get_frames_available()>0,"Godot mix yielded no PCM")
	var samples:=capture.get_buffer(capture.get_frames_available())
	var peak:=0.0
	for frame: Vector2 in samples:
		peak=maxf(peak,maxf(absf(frame.x),absf(frame.y)))
	expect(peak>.005 and peak<.97,"Actual mix must be audible and free of clipping")
	game.route.stop=2
	game._refresh()
	await frames(8)
	expect(score.beds[0].playing and score.beds[1].playing and score.gains[0]<1.0 and score.gains[1]>0.0,"Sun and rain must overlap, not cut")
	game.route.stop=5
	game._refresh()
	await frames(27)
	expect(not score.beds[0].playing and not score.beds[1].playing and score.beds[2].playing,"A rapid change must settle to snow only")
	var prior_roll: AudioStreamPlayback=score.beds[2].get_stream_playback()
	game._refresh()
	await frames(5)
	expect(prior_roll!=null and score.beds[2].get_stream_playback()==prior_roll,"A board refresh must not restart the music")
	game._choose_line("ribera")
	expect(score.line_cue.stream!=null and score.line_cue.stream.resource_path.ends_with("/ribera.ogg") and score.line==1,"Ribera must select its own line motif")
	click(Vector2(345,70))
	expect(game.pause_layer.visible,"The playable pause button must reveal the music control")
	click(Vector2(195,460))
	await frames(27)
	expect(not game.music_on and score.gains==[0.0,0.0,0.0] and not score.line_cue.playing,"Music control must lower all buses and stop the cue")
	click(Vector2(195,349))
	expect(not game.pause_layer.visible,"Continue must return to the playable board after changing music")
	var state:Dictionary=game.route.snapshot()
	game._tap(4)
	expect(state!=game.route.snapshot(),"Muting must not stop play")
	print("Playable Godot soundtrack checks (mixed peak %.3f): %s" % [peak,"PASS" if fails==0 else "FAIL"])
	quit(0 if fails==0 else 1)
