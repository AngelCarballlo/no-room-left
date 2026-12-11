extends SceneTree

var failures := 0

func _initialize() -> void:
	call_deferred("_test")

func check(ok: bool, message: String) -> void:
	if not ok:
		failures += 1
		printerr("FAIL: ",message)

func _test() -> void:
	var model = load("res://scripts/train_score.gd").new()
	root.add_child(model)
	if not model.has_method("cue_event"):
		check(false,"the existing sound controller exposes action cues")
		quit(1)
		return
	model.update_score(0,0,false)
	check(not model.cue_event(&"seat"),"the mute setting gates effects as well as the score")
	model.update_score(0,0,true)
	check(not model.cue_event(&"unrecognized"),"unknown states stay silent")
	var clips: Dictionary = {}
	for cue: StringName in [&"seat",&"blocked",&"doors",&"arrive"]:
		check(model.cue_event(cue),"a distinct short WAV exists for "+str(cue))
		var sample: AudioStreamWAV = model.action_cue.stream
		check(sample!=null and sample.get_length()<.7 and sample.get_length()>.04,"cue is short, but not zero length")
		if sample:
			check(not clips.has(sample.resource_path),"cue identity matches a distinct event")
			clips[sample.resource_path]=true
	model.set_suspended(true)
	check(not model.cue_event(&"doors"),"backgrounded game does not queue a phantom departure")
	model.set_suspended(false)
	check(model.cue_event(&"doors"),"effects return with the game")
	model.update_score(0,0,false)
	check(not model.action_cue.playing,"muting stops the effect already playing")
	model.set_suspended(true)
	model.queue_free()
	await create_timer(.36).timeout
	if failures==0:
		print("PASS: railway effects load, stay distinct and honor mute and focus")
	quit(0 if failures==0 else 1)
