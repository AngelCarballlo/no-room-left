extends Node

const WEATHER := ["sol","lluvia","nieve"]
const LINES := ["paseo","ribera","cumbre"]
const FADE := .72
const LEVEL := .66
const CUE_LEVEL := .49
const SILENT := -80.0
const ACTIONS := [&"seat",&"blocked",&"doors",&"arrive"]

var beds: Array[AudioStreamPlayer] = []
var motifs: Array[AudioStream] = []
var gains: Array[float] = [0.0,0.0,0.0]
var line_cue: AudioStreamPlayer
var action_cue: AudioStreamPlayer
var action_clips: Dictionary = {}
var wanted := -1
var line := -1
var enabled := true
var cue_gain := 0.0
var suspended := false

func _ready() -> void:
	for weather: String in WEATHER:
		var bed := _player("Tiempo_%s" % weather)
		bed.stream=_track(weather)
		if bed.stream is AudioStreamOggVorbis:
			bed.stream.loop=true
		beds.append(bed)
	for route_name: String in LINES:
		motifs.append(_track(route_name))
	line_cue=_player("Cambio_de_linea")
	action_cue=_player("Gestos_del_vagón")
	action_cue.volume_db=-10.0
	for kind: StringName in ACTIONS:
		var path := "res://assets/cues/%s.wav" % kind
		if ResourceLoader.exists(path):
			action_clips[kind]=load(path)
	set_process(false)

func update_score(weather: int, route_index: int, audible: bool) -> void:
	if wanted==weather and line==route_index and enabled==audible:
		return
	var new_line:=line>=0 and route_index!=line
	var was_enabled:=enabled
	wanted=weather
	line=route_index
	enabled=audible
	if not enabled:
		action_cue.stop()
	if enabled and wanted>=0 and wanted<beds.size() and beds[wanted].stream!=null and not beds[wanted].playing:
		beds[wanted].play()
		beds[wanted].stream_paused=suspended
	if enabled and was_enabled and new_line and line>=0 and line<motifs.size() and motifs[line]!=null:
		line_cue.stream=motifs[line]
		cue_gain=1.0
		line_cue.volume_db=linear_to_db(CUE_LEVEL)
		line_cue.play()
		line_cue.stream_paused=suspended
	set_process(true)

func cue_event(kind: StringName) -> bool:
	if not enabled or suspended or not action_clips.has(kind):
		return false
	action_cue.stream=action_clips[kind]
	action_cue.play()
	return true

func _process(dt: float) -> void:
	var settling:=false
	for i in range(beds.size()):
		var bed:=beds[i]
		var goal:=1.0 if enabled and i==wanted and bed.stream!=null else 0.0
		gains[i]=move_toward(gains[i],goal,dt/FADE)
		bed.volume_db=_gain(LEVEL,gains[i])
		if gains[i]<=0.0 and goal==0.0 and bed.playing:
			bed.stop()
		settling=settling or gains[i]!=goal
	var cue_target:=1.0 if enabled and line_cue.playing else 0.0
	cue_gain=move_toward(cue_gain,cue_target,dt/.25)
	line_cue.volume_db=_gain(CUE_LEVEL,cue_gain)
	if cue_gain==0.0 and line_cue.playing:
		line_cue.stop()
	set_process(settling or line_cue.playing)

func set_suspended(should_suspend: bool) -> void:
	suspended=should_suspend
	for bed in beds:
		bed.stream_paused=should_suspend
	line_cue.stream_paused=should_suspend
	if should_suspend:
		action_cue.stop()

func _gain(level: float, ramp: float) -> float:
	return linear_to_db(sqrt(ramp)*level) if ramp>0.0001 else SILENT

func _track(id: String) -> AudioStream:
	var path:="res://assets/score/%s.ogg" % id
	return load(path) as AudioStream if ResourceLoader.exists(path) else null

func _player(id: String) -> AudioStreamPlayer:
	var player:=AudioStreamPlayer.new()
	player.name=id
	player.volume_db=SILENT
	add_child(player)
	return player

func _exit_tree() -> void:
	for bed in beds:
		bed.stop()
	if is_instance_valid(line_cue):
		line_cue.stop()
	if is_instance_valid(action_cue):
		action_cue.stop()
